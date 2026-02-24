"""Market clearing service using merit order dispatch algorithm."""

import json
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.models import Bid, MarketResult, Load
from app.services.demand_service import DemandService


class MarketClearingService:
    """Service for clearing day-ahead electricity market using merit order."""

    def __init__(self, db: Session, demand_service: DemandService):
        """Initialize with database session and demand service."""
        self.db = db
        self.demand_service = demand_service

    def clear_day_ahead_market(self, game_id: int, turn: int, hour: int) -> MarketResult:
        """
        Clear day-ahead market for a specific delivery hour using merit order dispatch.

        Merit order: Accept bids in ascending price order until demand is met.
        MCP (Market Clearing Price) = price of marginal (highest-accepted) bid.

        Args:
            game_id: Game ID
            turn: Game turn (maps to hour in day-ahead)
            hour: Delivery hour (1-24)

        Returns:
            MarketResult with clearing price and accepted quantities

        Raises:
            ValueError: If no bids available
        """
        # Fetch all active bids for this delivery hour
        bids = self.db.query(Bid).filter(
            Bid.game_id == game_id,
            Bid.delivery_end == hour,
            Bid.market_type == "day_ahead",
            Bid.status == "active",
        ).all()

        if not bids:
            raise ValueError(f"No active bids for hour {hour}")

        # Get actual demand (stochastic)
        try:
            actual_demand = self.demand_service.generate_actual_demand(
                game_id=game_id, turn=turn, hour=hour
            )
        except ValueError:
            # No loads/forecast available - set minimal demand
            actual_demand = 0

        # Perform merit order dispatch: sort by price, accept cheapest first
        accepted_quantities = {}
        mcp = 0
        remaining_demand = actual_demand

        # Create list of (bid, block_index, block_data) tuples sorted by price
        bid_blocks_sorted = []
        for bid in bids:
            blocks = json.loads(bid.bid_blocks)
            for block_idx, block in enumerate(blocks):
                bid_blocks_sorted.append((bid, block_idx, block))

        # Sort by price (ascending)
        bid_blocks_sorted.sort(key=lambda x: x[2]["price_eur_per_mwh"])

        # Accept blocks in order of increasing price until demand is met
        for bid, block_idx, block in bid_blocks_sorted:
            if remaining_demand <= 0.001:  # Demand met (1 kW threshold)
                break

            block_qty = block["quantity_mw"]
            block_price = block["price_eur_per_mwh"]

            # Accept as much of this block as needed
            accept_qty = min(block_qty, remaining_demand)

            if bid.id not in accepted_quantities:
                accepted_quantities[bid.id] = 0
            accepted_quantities[bid.id] += accept_qty

            remaining_demand -= accept_qty
            mcp = block_price  # Update MCP to this block's price

        # Update bids with accepted quantities and status
        for bid in bids:
            bid.accepted_quantity = accepted_quantities.get(bid.id, 0)
            blocks = json.loads(bid.bid_blocks)
            total_capacity = sum(b["quantity_mw"] for b in blocks)

            if bid.accepted_quantity > 0.001:  # Small threshold for numerical precision
                if bid.accepted_quantity >= total_capacity - 0.001:
                    bid.status = "accepted"
                else:
                    bid.status = "partially_filled"
            else:
                bid.status = "rejected"

        self.db.commit()

        # Calculate total accepted generation
        total_accepted = sum(accepted_quantities.values())

        # Get total forecast demand
        total_forecast = self.db.query(func.sum(Load.demand_forecast_mw)).filter(
            Load.game_id == game_id,
            Load.turn == turn,
            Load.hour == hour,
        ).scalar() or 0

        # Create market result record
        market_result = MarketResult(
            game_id=game_id,
            turn=turn,
            hour=hour,
            market_type="day_ahead",
            clearing_price=mcp,
            demand_forecast=total_forecast,
            demand_actual=actual_demand,
            total_accepted_generation=total_accepted,
        )

        self.db.add(market_result)
        self.db.commit()

        return market_result
