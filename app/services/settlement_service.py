"""Settlement service - calculate player financial positions and update balances."""

import json
from typing import Optional, Dict, List
from sqlalchemy.orm import Session
from sqlalchemy import and_
from app.models import Bid, MarketResult, Player, Transaction, Game
from app.services.demand_service import DemandService


class SettlementService:
    """Settle market results: calculate revenues, costs, and update player balances."""

    def __init__(self, db: Session, demand_service: Optional[DemandService] = None):
        """Initialize settlement service.
        
        Args:
            db: Database session
            demand_service: Optional DemandService instance for demand reference
        """
        self.db = db
        self.demand_service = demand_service

    def settle_market(self, game_id: int, turn: int, hour: int) -> Dict:
        """Settle day-ahead market for a specific hour.
        
        Calculate revenue and costs for each player:
        - Revenue: accepted_quantity × clearing_price (MCP)
        - Variable costs: accepted_quantity × marginal_cost
        - Fixed costs: hourly operational costs
        - Startup costs: costs for units turning on
        - Fixed revenue/costs: per-turn, per-player, not per-unit
        
        Update player cash balances and create audit trail.
        
        Args:
            game_id: Game ID
            turn: Current turn
            hour: Market hour (0-23)
            
        Returns:
            Settlement summary dict with total revenues/costs per player
        """
        # Query market result to get clearing price (MCP)
        market_result = self.db.query(MarketResult).filter(
            and_(
                MarketResult.game_id == game_id,
                MarketResult.turn == turn,
                MarketResult.hour == hour,
                MarketResult.market_type == "day_ahead"
            )
        ).first()

        if not market_result:
            # No market clearing result for this hour - skip settlement
            return {}

        clearing_price = market_result.clearing_price

        # Query all players in the game
        players = self.db.query(Player).filter(Player.game_id == game_id).all()

        settlement_summary = {}

        for player in players:
            # Query all accepted bids for this player in this market hour
            accepted_bids = self.db.query(Bid).filter(
                and_(
                    Bid.player_id == player.id,
                    Bid.game_id == game_id,
                    Bid.market_type == "day_ahead",
                    Bid.delivery_start <= hour,
                    Bid.delivery_end >= hour,
                    Bid.status == "accepted",
                    Bid.accepted_quantity > 0
                )
            ).all()

            # Calculate financial position
            total_revenue = 0.0
            total_variable_cost = 0.0
            total_startup_cost = 0.0
            unit_count = 0

            for bid in accepted_bids:
                # Revenue: accepted_quantity × clearing_price
                bid_revenue = bid.accepted_quantity * clearing_price
                total_revenue += bid_revenue

                # Variable cost: accepted_quantity × marginal_cost
                if bid.generator:
                    variable_cost = bid.accepted_quantity * bid.generator.marginal_cost
                    total_variable_cost += variable_cost

                    # Startup cost: apply once per unit per turn if just turned on
                    # For simplicity, check if bid is in first hour of turn
                    # (More sophisticated: track generator status transitions)
                    if bid.generator.startup_cost and hour == 0:
                        total_startup_cost += bid.generator.startup_cost

                unit_count += 1

            # Fixed costs (placeholder - per turn, per player)
            # Typical: maintenance, overhead per hour
            hourly_fixed_cost = 100.0 * unit_count if unit_count > 0 else 0  # €100/unit/hour

            # Calculate net impact
            net_settlement = total_revenue - total_variable_cost - hourly_fixed_cost - total_startup_cost

            # Update player cash balance
            player.cash_balance += net_settlement

            # Create transaction audit trail entries
            if total_revenue > 0:
                revenue_transaction = Transaction(
                    game_id=game_id,
                    player_id=player.id,
                    turn=turn,
                    hour=hour,
                    transaction_type="market_revenue",
                    amount=total_revenue,
                    description=f"Market revenue from {len(accepted_bids)} accepted bid(s): {total_revenue:.2f} €"
                )
                self.db.add(revenue_transaction)

            if total_variable_cost > 0:
                variable_cost_transaction = Transaction(
                    game_id=game_id,
                    player_id=player.id,
                    turn=turn,
                    hour=hour,
                    transaction_type="variable_cost",
                    amount=-total_variable_cost,
                    description=f"Variable costs: {total_variable_cost:.2f} €"
                )
                self.db.add(variable_cost_transaction)

            if hourly_fixed_cost > 0:
                fixed_cost_transaction = Transaction(
                    game_id=game_id,
                    player_id=player.id,
                    turn=turn,
                    hour=hour,
                    transaction_type="fixed_cost",
                    amount=-hourly_fixed_cost,
                    description=f"Hourly fixed costs: {hourly_fixed_cost:.2f} €"
                )
                self.db.add(fixed_cost_transaction)

            if total_startup_cost > 0:
                startup_cost_transaction = Transaction(
                    game_id=game_id,
                    player_id=player.id,
                    turn=turn,
                    hour=hour,
                    transaction_type="startup_cost",
                    amount=-total_startup_cost,
                    description=f"Startup costs: {total_startup_cost:.2f} €"
                )
                self.db.add(startup_cost_transaction)

            settlement_summary[player.id] = {
                "player_company": player.company_name,
                "revenue": total_revenue,
                "variable_cost": total_variable_cost,
                "fixed_cost": hourly_fixed_cost,
                "startup_cost": total_startup_cost,
                "net_settlement": net_settlement,
                "cash_balance_after": player.cash_balance,
                "bankrupt": player.cash_balance < 0
            }

        # Commit all changes
        self.db.commit()

        return settlement_summary
