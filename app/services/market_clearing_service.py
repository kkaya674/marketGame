"""Market clearing service using merit order dispatch algorithm."""

from typing import Dict, List, Optional, Tuple

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.models import Bid, Load, MarketResult
from app.services.bid_service import bid_blocks
from app.services.demand_service import DemandService


class MarketClearingService:
    """Service for clearing day-ahead electricity market using merit order."""

    def __init__(self, db: Session, demand_service: DemandService):
        """Initialize with database session and demand service."""
        self.db = db
        self.demand_service = demand_service

    def _active_bids_for_hour(self, game_id: int, turn: int, hour: int) -> List[Bid]:
        """Active day-ahead bids for the given game/turn/hour.

        ``Bid.turn`` is nullable for legacy rows created before the turn column
        existed; those are treated as belonging to the requested turn.
        """
        return (
            self.db.query(Bid)
            .filter(
                Bid.game_id == game_id,
                or_(Bid.turn == turn, Bid.turn.is_(None)),
                Bid.delivery_start <= hour,
                Bid.delivery_end >= hour,
                Bid.market_type == "day_ahead",
                Bid.status == "active",
            )
            .order_by(Bid.id.asc())
            .all()
        )

    def clear_day_ahead_market(
        self,
        game_id: int,
        turn: int,
        hour: int,
        actual_demand: Optional[float] = None,
        commit: bool = True,
    ) -> MarketResult:
        """Clear the day-ahead market for one delivery hour using merit order.

        Merit order: accept bid blocks in ascending price order until demand is
        met. MCP is the price of the marginal (last accepted) block.
        """
        if not (1 <= hour <= 24):
            raise ValueError("Hour must be between 1 and 24")

        bids = self._active_bids_for_hour(game_id, turn, hour)
        if not bids:
            raise ValueError(f"No active bids for hour {hour}")

        if actual_demand is None:
            try:
                actual_demand = self.demand_service.generate_actual_demand(
                    game_id=game_id, turn=turn, hour=hour, commit=commit
                )
            except ValueError:
                # Missing load forecast (legacy/incomplete game): clear with 0 demand
                actual_demand = 0.0
        actual_demand = float(actual_demand or 0.0)

        # Expand blocks: (bid, block_index, quantity, price)
        bid_blocks_sorted: List[Tuple[Bid, int, float, float]] = []
        bid_total_capacity: Dict[int, float] = {}
        for bid in bids:
            blocks = bid_blocks(bid)
            bid_total_capacity[bid.id] = sum(b["quantity_mw"] for b in blocks)
            for block_idx, block in enumerate(blocks):
                bid_blocks_sorted.append(
                    (
                        bid,
                        block_idx,
                        float(block["quantity_mw"]),
                        float(block["price_eur_per_mwh"]),
                    )
                )

        bid_blocks_sorted.sort(key=lambda x: (x[3], x[0].id, x[1]))

        accepted_quantities: Dict[int, float] = {}
        mcp = 0.0
        remaining_demand = actual_demand
        tolerance = 1e-6

        for bid, _block_idx, block_qty, block_price in bid_blocks_sorted:
            if remaining_demand <= tolerance:
                break
            if block_qty <= 0:
                continue
            accept_qty = min(block_qty, remaining_demand)
            accepted_quantities[bid.id] = accepted_quantities.get(bid.id, 0.0) + accept_qty
            remaining_demand -= accept_qty
            mcp = block_price

        # Update bids with accepted quantities and status
        total_accepted = 0.0
        for bid in bids:
            accepted = accepted_quantities.get(bid.id, 0.0)
            bid.accepted_quantity = accepted
            total_accepted += accepted
            capacity = bid_total_capacity.get(bid.id, 0.0)
            if accepted > tolerance:
                if accepted >= capacity - tolerance:
                    bid.status = "accepted"
                else:
                    bid.status = "partially_filled"
            else:
                bid.status = "rejected"

        # Total forecast demand for this game/turn/hour
        total_forecast = (
            self.db.query(func.sum(Load.demand_forecast_mw))
            .filter(
                Load.game_id == game_id,
                Load.turn == turn,
                Load.hour == hour,
            )
            .scalar()
            or 0.0
        )

        market_result = MarketResult(
            game_id=game_id,
            turn=turn,
            hour=hour,
            market_type="day_ahead",
            clearing_price=mcp,
            demand_forecast=float(total_forecast),
            demand_actual=actual_demand,
            total_accepted_generation=total_accepted,
        )
        self.db.add(market_result)
        if commit:
            self.db.commit()
            self.db.refresh(market_result)
        else:
            self.db.flush()
        return market_result
