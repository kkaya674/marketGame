"""Turn service - manages game turn advancement and state transitions."""

import random
from typing import Dict, Optional
from sqlalchemy.orm import Session
from sqlalchemy import and_
from app.models import (
    Game, Player, Generator, Load, MarketResult, Transaction, Bid, Event
)
from app.services.market_clearing_service import MarketClearingService
from app.services.settlement_service import SettlementService
from app.services.demand_service import DemandService


class TurnService:
    """Orchestrate game turn advancement with market clearing and settlement."""

    def __init__(self, db: Session):
        """Initialize turn service.
        
        Args:
            db: Database session
        """
        self.db = db
        self.demand = DemandService(db)
        self.market_clearing = MarketClearingService(db, self.demand)
        self.settlement = SettlementService(db)

    def advance_turn(self, game_id: int) -> Dict:
        """Advance game by one turn, processing all hourly market operations.
        
        Workflow:
        1. Validate game status
        2. Generate stochastic demand events
        3. For each hour (0-23):
           a. Clear day-ahead market
           b. Execute financial settlement
        4. Apply fixed costs to all players
        5. Update generator statuses (maintenance end checks)
        6. Generate maintenance events
        7. Increment turn counter
        8. Create event records
        
        Args:
            game_id: Game ID
            
        Returns:
            Turn summary dict with status, market results, events
        """
        game = self.db.query(Game).filter(Game.id == game_id).first()
        if not game:
            raise ValueError(f"Game {game_id} not found")

        if game.status != "in_progress":
            raise ValueError(f"Game status is {game.status}, cannot advance turn")

        current_turn = game.current_turn or 0

        # === STEP 1: Generate Stochastic Demand for All Hours ===
        demand_events = self._generate_stochastic_demand(game_id)

        # === STEP 2: Market Clearing & Settlement for Each Hour ===
        market_results_all_hours = []
        for hour in range(24):
            try:
                # Clear market for this hour
                market_result = self.market_clearing.clear_day_ahead_market(
                    game_id=game_id,
                    turn=current_turn,
                    hour=hour
                )
                market_results_all_hours.append(market_result)

                # Settle market (calculate revenues/costs)
                settlement_summary = self.settlement.settle_market(
                    game_id=game_id,
                    turn=current_turn,
                    hour=hour
                )
            except ValueError as e:
                # No bids for this hour - skip market clearing
                if "No active bids" not in str(e):
                    raise  # Re-raise if it's a different error
                market_results_all_hours.append(None)
                continue

        # === STEP 3: Apply Fixed Costs to All Players ===
        players = self.db.query(Player).filter(Player.game_id == game_id).all()
        fixed_cost_events = []
        for player in players:
            # Calculate fixed O&M costs for online generators
            total_fixed_cost = self._calculate_fixed_costs(game_id, player.id)
            
            if total_fixed_cost > 0:
                # Deduct fixed costs from cash balance
                player.cash_balance -= total_fixed_cost
                
                # Create transaction record
                transaction = Transaction(
                    game_id=game_id,
                    player_id=player.id,
                    turn=current_turn,
                    hour=0,  # Fixed costs recorded at hour 0
                    transaction_type="fixed_cost",
                    amount=-total_fixed_cost,
                    description=f"Daily fixed operating costs: €{total_fixed_cost:.2f}"
                )
                self.db.add(transaction)
                fixed_cost_events.append((player.id, total_fixed_cost))

        # === STEP 4: Generate Maintenance Events ===
        maintenance_events = self._generate_maintenance_events(game_id, current_turn)

        # === STEP 5: Update Generator Status (Maintenance End) ===
        generators = self.db.query(Generator).filter(Generator.game_id == game_id).all()
        for gen in generators:
            if gen.status == "offline" and gen.maintenance_end_turn:
                if current_turn >= gen.maintenance_end_turn:
                    # Maintenance period over, bring online
                    gen.status = "online"

        # === STEP 6: Increment Turn Counter ===
        game.current_turn = current_turn + 1

        # === STEP 7: Create Event Records ===
        self._record_turn_events(game_id, current_turn, demand_events, maintenance_events)

        # Commit all changes
        self.db.commit()

        return {
            "turn": game.current_turn,
            "status": "success",
            "demand_events": demand_events,
            "maintenance_events": maintenance_events,
            "fixed_costs_applied": len(fixed_cost_events),
            "market_results": len([r for r in market_results_all_hours if r])
        }

    def _generate_stochastic_demand(self, game_id: int) -> Dict:
        """Generate stochastic demand variations for all loads.
        
        Applies random normal factor N(0, 0.10) clamped to ±20% bounds.
        
        Returns:
            Summary dict with demand statistics
        """
        loads = self.db.query(Load).filter(Load.game_id == game_id).all()
        
        demand_changes = []
        for load in loads:
            # Generate random factor: N(0, 0.10), clamped to ±20%
            factor = random.gauss(0, 0.10)
            factor = max(-0.20, min(0.20, factor))  # Clamp to ±20%
            
            # Update actual demand
            forecast = load.demand_forecast_mw
            actual = forecast * (1 + factor)
            load.demand_mw = actual
            
            demand_changes.append({
                "load_id": load.id,
                "forecast": forecast,
                "actual": actual,
                "deviation_pct": factor * 100
            })

        return {
            "total_loads": len(loads),
            "changes": demand_changes
        }

    def _calculate_fixed_costs(self, game_id: int, player_id: int) -> float:
        """Calculate daily fixed O&M costs for player's online generators.
        
        Fixed costs: €100/unit/day for online generators
        
        Returns:
            Total fixed cost in €
        """
        generators = self.db.query(Generator).filter(
            and_(
                Generator.game_id == game_id,
                Generator.player_id == player_id,
                Generator.status == "online"
            )
        ).all()
        
        # €100 per unit per day
        return len(generators) * 100.0

    def _generate_maintenance_events(self, game_id: int, turn: int) -> list:
        """Randomly select generators for maintenance.
        
        Probabilities by type:
        - Coal: 7.5%
        - Gas: 7.5%
        - Nuclear: 5.5%
        - Wind: 3.5%
        
        Duration:
        - Coal: 2 turns
        - Gas: 1 turn
        - Nuclear: 3 turns
        - Wind: 1 turn
        
        Returns:
            List of maintenance events
        """
        maintenance_events = []
        
        generators = self.db.query(Generator).filter(
            and_(
                Generator.game_id == game_id,
                Generator.status == "online"
            )
        ).all()

        # Maintenance probabilities by type
        probabilities = {
            "Coal": 0.075,
            "Gas": 0.075,
            "Nuclear": 0.055,
            "Wind": 0.035
        }

        # Maintenance durations by type
        durations = {
            "Coal": 2,
            "Gas": 1,
            "Nuclear": 3,
            "Wind": 1
        }

        for gen in generators:
            gen_type = gen.gen_type
            prob = probabilities.get(gen_type, 0.05)
            
            # Check if this generator enters maintenance
            if random.random() < prob:
                duration = durations.get(gen_type, 1)
                gen.status = "offline"
                gen.maintenance_end_turn = turn + duration
                
                maintenance_events.append({
                    "generator_id": gen.id,
                    "generator_name": gen.name,
                    "type": gen_type,
                    "duration_turns": duration,
                    "end_turn": turn + duration
                })

        return maintenance_events

    def _record_turn_events(self, game_id: int, turn: int, demand_events: Dict, maintenance_events: list):
        """Create Event records for major occurrences.
        
        Args:
            game_id: Game ID
            turn: Turn number
            demand_events: Demand event summary
            maintenance_events: List of maintenance events
        """
        # Record demand volatility event
        demand_changes = demand_events.get("changes", [])
        max_deviation = max([abs(c["deviation_pct"]) for c in demand_changes], default=0)
        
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
                description=f"Demand volatility detected: max ±{max_deviation:.1f}%"
            )
            self.db.add(event)

        # Record maintenance events
        for maint in maintenance_events:
            event = Event(
                game_id=game_id,
                turn=turn,
                event_type="maintenance",
                severity="medium",
                affected_asset_id=maint["generator_id"],
                description=f"Generator {maint['generator_name']} ({maint['type']}) entering maintenance for {maint['duration_turns']} turns"
            )
            self.db.add(event)
