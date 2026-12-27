"""Turn service - manages game turn advancement and state transitions."""

import logging
import random
from typing import Dict, List

from sqlalchemy import and_
from sqlalchemy.orm import Session

from app.models import Event, Game, Generator, Load, Player, Transaction
from app.services.ai_service import AIService
from app.services.demand_service import DemandService
from app.services.market_clearing_service import MarketClearingService
from app.services.settlement_service import SettlementService

logger = logging.getLogger(__name__)


class TurnService:
    """Orchestrate game turn advancement with market clearing and settlement."""

    def __init__(self, db: Session):
        self.db = db
        self.demand = DemandService(db)
        self.market_clearing = MarketClearingService(db, self.demand)
        self.settlement = SettlementService(db, self.demand)
        self.ai = AIService(db)

    # ------------------------------------------------------------------
    # Main turn workflow
    # ------------------------------------------------------------------
    def advance_turn(self, game_id: int) -> Dict:
        """Process the current turn (1..24 hours) and advance the game state."""
        game = self.db.query(Game).filter(Game.id == game_id).first()
        if not game:
            raise ValueError(f"Game {game_id} not found")
        if game.status != "in_progress":
            raise ValueError(f"Game status is {game.status}, cannot advance turn")

        processed_turn = game.current_turn if (game.current_turn or 0) > 0 else 1
        if game.current_turn != processed_turn:
            game.current_turn = processed_turn
            self.db.flush()

        try:
            # 1. AI players submit day-ahead bids for all 24 hours.
            ai_bids_submitted = self.ai.ai_submit_bids(
                game_id=game_id, turn=processed_turn, commit=False
            )

            # 2. For each delivery hour 1..24: demand -> clearing -> settlement.
            market_results = []
            total_energy_traded = 0.0
            for hour in range(1, 25):
                try:
                    actual_demand = self.demand.generate_actual_demand(
                        game_id=game_id, turn=processed_turn, hour=hour, commit=False
                    )
                except ValueError:
                    # Legacy/incomplete game without demand rows for this hour.
                    actual_demand = 0.0
                    logger.debug(
                        "No demand forecast for game=%s turn=%s hour=%s",
                        game_id,
                        processed_turn,
                        hour,
                    )

                try:
                    market_result = self.market_clearing.clear_day_ahead_market(
                        game_id=game_id,
                        turn=processed_turn,
                        hour=hour,
                        actual_demand=actual_demand,
                        commit=False,
                    )
                except ValueError as exc:
                    if "No active bids" in str(exc):
                        continue
                    raise

                market_results.append(market_result)
                total_energy_traded += float(market_result.total_accepted_generation or 0.0)
                self.settlement.settle_market(
                    game_id=game_id, turn=processed_turn, hour=hour, commit=False
                )

            # 3. Daily fixed O&M costs (once per online generator per turn).
            fixed_costs_applied = 0
            players = self.db.query(Player).filter(Player.game_id == game_id).all()
            for player in players:
                total_fixed_cost = self._calculate_fixed_costs(game_id, player.id)
                if total_fixed_cost > 0:
                    player.cash_balance = float(player.cash_balance or 0.0) - total_fixed_cost
                    player.cumulative_profit = (
                        float(player.cumulative_profit or 0.0) - total_fixed_cost
                    )
                    self.db.add(
                        Transaction(
                            game_id=game_id,
                            player_id=player.id,
                            turn=processed_turn,
                            hour=24,
                            transaction_type="fixed_cost",
                            amount=-total_fixed_cost,
                            description=f"Daily fixed operating costs: €{total_fixed_cost:.2f}",
                        )
                    )
                    fixed_costs_applied += 1

            # 4. Bring generators whose maintenance ended back online.
            generators = (
                self.db.query(Generator).filter(Generator.game_id == game_id).all()
            )
            for gen in generators:
                if (
                    gen.status == "offline"
                    and gen.maintenance_end_turn is not None
                    and processed_turn >= gen.maintenance_end_turn
                ):
                    gen.status = "online"
                    gen.maintenance_end_turn = None

            # 5. New random maintenance events for the next turn.
            maintenance_events = self._generate_maintenance_events(game_id, processed_turn)

            # 6. Event records (demand volatility, maintenance, turn summary).
            demand_summary = self._summarize_demand(game_id, processed_turn)
            created_events = self._record_turn_events(
                game_id=game_id,
                turn=processed_turn,
                demand_events=demand_summary,
                maintenance_events=maintenance_events,
                market_results_count=len(market_results),
                energy_traded=total_energy_traded,
            )

            # 7. Advance game state.
            game.last_processed_turn = processed_turn
            if processed_turn >= game.max_turns:
                game.status = "completed"
                game.current_turn = game.max_turns
            else:
                game.current_turn = processed_turn + 1

            self.db.commit()
            self.db.refresh(game)

            return {
                "turn": game.current_turn,
                "processed_turn": processed_turn,
                "status": game.status,
                "market_results_count": len(market_results),
                "events": created_events,
                "ai_bids_submitted": ai_bids_submitted,
                "fixed_costs_applied": fixed_costs_applied,
                "demand_events": demand_summary,
                "maintenance_events": maintenance_events,
                "market_results": len(market_results),
                "game": game,
            }
        except Exception:
            self.db.rollback()
            raise

    # ------------------------------------------------------------------
    # Demand summary (for volatility events)
    # ------------------------------------------------------------------
    def _summarize_demand(self, game_id: int, turn: int) -> Dict:
        loads = (
            self.db.query(Load)
            .filter(
                Load.game_id == game_id,
                Load.turn == turn,
                Load.demand_forecast_mw > 0,
            )
            .all()
        )
        changes = []
        for load in loads:
            forecast = float(load.demand_forecast_mw or 0.0)
            actual = float(load.demand_mw or 0.0)
            deviation_pct = ((actual - forecast) / forecast * 100.0) if forecast else 0.0
            changes.append(
                {
                    "load_id": load.id,
                    "forecast": forecast,
                    "actual": actual,
                    "deviation_pct": deviation_pct,
                }
            )
        return {"total_loads": len(loads), "changes": changes}

    # ------------------------------------------------------------------
    # Costs
    # ------------------------------------------------------------------
    def _calculate_fixed_costs(self, game_id: int, player_id: int) -> float:
        """Daily fixed O&M costs: €100 per online generator per turn."""
        count = (
            self.db.query(Generator)
            .filter(
                and_(
                    Generator.game_id == game_id,
                    Generator.player_id == player_id,
                    Generator.status == "online",
                )
            )
            .count()
        )
        return float(count) * 100.0

    # ------------------------------------------------------------------
    # Maintenance
    # ------------------------------------------------------------------
    def _generate_maintenance_events(self, game_id: int, turn: int) -> List[Dict]:
        """Randomly select online generators for maintenance (deterministic RNG per call)."""
        maintenance_events: List[Dict] = []
        generators = (
            self.db.query(Generator)
            .filter(
                and_(
                    Generator.game_id == game_id,
                    Generator.status == "online",
                )
            )
            .all()
        )

        probabilities = {
            "Coal": 0.075,
            "Gas": 0.075,
            "Nuclear": 0.055,
            "Wind": 0.035,
        }
        durations = {
            "Coal": 2,
            "Gas": 1,
            "Nuclear": 3,
            "Wind": 1,
        }

        for gen in generators:
            gen_type = gen.gen_type
            prob = probabilities.get(gen_type, 0.05)
            if random.random() < prob:
                duration = durations.get(gen_type, 1)
                gen.status = "offline"
                gen.maintenance_end_turn = turn + duration
                maintenance_events.append(
                    {
                        "generator_id": gen.id,
                        "generator_name": gen.name,
                        "type": gen_type,
                        "duration_turns": duration,
                        "end_turn": turn + duration,
                    }
                )
        return maintenance_events

    # ------------------------------------------------------------------
    # Event records
    # ------------------------------------------------------------------
    def _record_turn_events(
        self,
        game_id: int,
        turn: int,
        demand_events: Dict,
        maintenance_events: List[Dict],
        market_results_count: int = 0,
        energy_traded: float = 0.0,
    ) -> List[Dict]:
        """Create Event rows for the processed turn and return API summaries."""
        created: List[Dict] = []
        changes = demand_events.get("changes", [])
        max_deviation = max(
            (abs(c["deviation_pct"]) for c in changes),
            default=0.0,
        )
        if max_deviation > 10:
            severity = "low"
            if max_deviation > 15:
                severity = "medium"
            if max_deviation > 18:
                severity = "high"
            event = Event(
                game_id=game_id,
                turn=turn,
                event_type="demand_volatility",
                severity=severity,
                description=f"Demand volatility detected: max ±{max_deviation:.1f}%",
            )
            self.db.add(event)
            created.append(
                {
                    "event_type": event.event_type,
                    "severity": event.severity,
                    "description": event.description,
                    "affected_asset_id": None,
                }
            )

        for maint in maintenance_events:
            event = Event(
                game_id=game_id,
                turn=turn,
                event_type="maintenance",
                severity="medium",
                affected_asset_id=maint["generator_id"],
                description=(
                    f"Generator {maint['generator_name']} ({maint['type']}) entering "
                    f"maintenance for {maint['duration_turns']} turns"
                ),
            )
            self.db.add(event)
            created.append(
                {
                    "event_type": event.event_type,
                    "severity": event.severity,
                    "description": event.description,
                    "affected_asset_id": maint["generator_id"],
                }
            )

        # Deterministic turn summary event so clients always have feedback.
        summary = Event(
            game_id=game_id,
            turn=turn,
            event_type="turn_completed",
            severity="low",
            description=(
                f"Turn {turn} processed: {market_results_count}/24 hours cleared, "
                f"{energy_traded:.1f} MWh traded"
            ),
        )
        self.db.add(summary)
        created.append(
            {
                "event_type": summary.event_type,
                "severity": summary.severity,
                "description": summary.description,
                "affected_asset_id": None,
            }
        )
        self.db.flush()
        return created
