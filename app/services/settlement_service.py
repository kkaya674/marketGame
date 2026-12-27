"""Settlement service - calculate player financial positions and update balances."""

from typing import Dict, Optional

from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from app.models import Bid, MarketResult, Player, Transaction
from app.services.demand_service import DemandService

SETTLEMENT_TRANSACTION_TYPES = ("market_revenue", "variable_cost", "startup_cost")


class SettlementService:
    """Settle market results: calculate revenues, costs, and update player balances."""

    def __init__(self, db: Session, demand_service: Optional[DemandService] = None):
        self.db = db
        self.demand_service = demand_service

    def settle_market(
        self, game_id: int, turn: int, hour: int, commit: bool = True
    ) -> Dict:
        """Settle day-ahead market for one delivery hour.

        Counts both ``accepted`` and ``partially_filled`` bids:
        - Revenue: accepted_quantity × clearing_price (MCP)
        - Variable cost: accepted_quantity × generator.marginal_cost
        - Startup cost: once per generator when accepted in the first hour (hour 1)
        - Fixed costs are applied once per turn in TurnService (not here) to avoid
          double charging.

        Updates player.cash_balance and player.cumulative_profit and records
        transaction audit trail entries. Calling it twice for the same
        game/turn/hour is a no-op.
        """
        market_result = (
            self.db.query(MarketResult)
            .filter(
                and_(
                    MarketResult.game_id == game_id,
                    MarketResult.turn == turn,
                    MarketResult.hour == hour,
                    MarketResult.market_type == "day_ahead",
                )
            )
            .first()
        )
        if not market_result:
            return {}

        # Idempotency guard: do not settle the same hour twice.
        already_settled = (
            self.db.query(Transaction.id)
            .filter(
                Transaction.game_id == game_id,
                Transaction.turn == turn,
                Transaction.hour == hour,
                Transaction.transaction_type.in_(SETTLEMENT_TRANSACTION_TYPES),
            )
            .first()
        )
        if already_settled:
            return {}

        clearing_price = float(market_result.clearing_price or 0.0)
        players = self.db.query(Player).filter(Player.game_id == game_id).all()
        settlement_summary: Dict[int, Dict] = {}

        for player in players:
            accepted_bids = (
                self.db.query(Bid)
                .filter(
                    and_(
                        Bid.player_id == player.id,
                        Bid.game_id == game_id,
                        or_(Bid.turn == turn, Bid.turn.is_(None)),
                        Bid.market_type == "day_ahead",
                        Bid.delivery_start <= hour,
                        Bid.delivery_end >= hour,
                        Bid.status.in_(("accepted", "partially_filled")),
                        Bid.accepted_quantity > 0,
                    )
                )
                .all()
            )

            total_revenue = 0.0
            total_variable_cost = 0.0
            total_startup_cost = 0.0
            startup_charged_generators = set()

            for bid in accepted_bids:
                accepted_qty = float(bid.accepted_quantity or 0.0)
                total_revenue += accepted_qty * clearing_price

                if bid.generator is not None:
                    total_variable_cost += accepted_qty * float(
                        bid.generator.marginal_cost or 0.0
                    )
                    # Startup cost applies once per generator at the start of the day
                    if (
                        hour == 1
                        and bid.generator.startup_cost
                        and bid.generator.id not in startup_charged_generators
                    ):
                        total_startup_cost += float(bid.generator.startup_cost)
                        startup_charged_generators.add(bid.generator.id)

            hourly_fixed_cost = 0.0  # Fixed O&M is charged once per turn in TurnService
            net_settlement = (
                total_revenue - total_variable_cost - total_startup_cost - hourly_fixed_cost
            )

            # Update player cash and cumulative profit
            player.cash_balance = float(player.cash_balance or 0.0) + net_settlement
            player.cumulative_profit = float(player.cumulative_profit or 0.0) + net_settlement

            if total_revenue > 0:
                self.db.add(
                    Transaction(
                        game_id=game_id,
                        player_id=player.id,
                        turn=turn,
                        hour=hour,
                        transaction_type="market_revenue",
                        amount=total_revenue,
                        description=f"Market revenue from {len(accepted_bids)} accepted bid(s): {total_revenue:.2f} €",
                    )
                )
            if total_variable_cost > 0:
                self.db.add(
                    Transaction(
                        game_id=game_id,
                        player_id=player.id,
                        turn=turn,
                        hour=hour,
                        transaction_type="variable_cost",
                        amount=-total_variable_cost,
                        description=f"Variable costs: {total_variable_cost:.2f} €",
                    )
                )
            if total_startup_cost > 0:
                self.db.add(
                    Transaction(
                        game_id=game_id,
                        player_id=player.id,
                        turn=turn,
                        hour=hour,
                        transaction_type="startup_cost",
                        amount=-total_startup_cost,
                        description=f"Startup costs: {total_startup_cost:.2f} €",
                    )
                )

            settlement_summary[player.id] = {
                "player_company": player.company_name,
                "revenue": total_revenue,
                "variable_cost": total_variable_cost,
                "fixed_cost": hourly_fixed_cost,
                "startup_cost": total_startup_cost,
                "net_settlement": net_settlement,
                "cash_balance_after": player.cash_balance,
                "bankrupt": player.cash_balance < 0,
            }

        if commit:
            self.db.commit()
        else:
            self.db.flush()

        return settlement_summary
