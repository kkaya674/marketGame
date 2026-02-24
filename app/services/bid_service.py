"""Bid submission service for market bidding logic."""

import json
from sqlalchemy.orm import Session
from typing import List, Dict, Any
from datetime import datetime

from app.models import Bid, Generator, Player, Game
from app.db.database import Base


class BidService:
    """Service for handling bid submission, modification, and cancellation."""

    def __init__(self, db: Session):
        """Initialize with database session."""
        self.db = db

    def submit_bid(
        self,
        player_id: int,
        generator_id: int,
        market_type: str,
        blocks: List[Dict[str, float]],
        delivery_hour: int,
    ) -> Bid:
        """
        Submit a new bid or replace existing bid for the same generator/hour.

        Args:
            player_id: ID of player submitting bid
            generator_id: ID of generator for this bid
            market_type: Type of market ("day_ahead", "intraday")
            blocks: List of price blocks [{"quantity_mw": X, "price_eur_per_mwh": Y}, ...]
            delivery_hour: Delivery hour (1-24)

        Returns:
            Created Bid object

        Raises:
            ValueError: If bid validation fails
        """
        # Validate inputs
        self._validate_bid(player_id, generator_id, blocks, delivery_hour)

        # Check if player owns the generator
        generator = self.db.query(Generator).filter(Generator.id == generator_id).first()
        if not generator or generator.player_id != player_id:
            raise ValueError("Player does not own this generator")

        # Cancel any existing active bid for same generator/hour
        existing_bid = self.db.query(Bid).filter(
            Bid.player_id == player_id,
            Bid.generator_id == generator_id,
            Bid.delivery_end == delivery_hour,
            Bid.market_type == market_type,
            Bid.status == "active",
        ).first()

        if existing_bid:
            existing_bid.status = "cancelled"
            self.db.flush()

        # Create new bid
        bid = Bid(
            game_id=generator.game_id,
            player_id=player_id,
            generator_id=generator_id,
            market_type=market_type,
            delivery_start=delivery_hour,
            delivery_end=delivery_hour,
            bid_blocks=json.dumps(blocks),
            status="active",
        )

        self.db.add(bid)
        self.db.commit()
        self.db.refresh(bid)

        return bid

    def cancel_bid(self, player_id: int, bid_id: int) -> Bid:
        """
        Cancel an active bid.

        Args:
            player_id: ID of player cancelling bid
            bid_id: ID of bid to cancel

        Returns:
            Cancelled Bid object

        Raises:
            ValueError: If bid not found, already cancelled, or doesn't belong to player
        """
        bid = self.db.query(Bid).filter(Bid.id == bid_id).first()

        if not bid:
            raise ValueError(f"Bid {bid_id} not found")

        if bid.player_id != player_id:
            raise ValueError("Player does not own this bid")

        if bid.status != "active":
            raise ValueError(f"Cannot cancel bid with status '{bid.status}'")

        bid.status = "cancelled"
        self.db.commit()
        self.db.refresh(bid)

        return bid

    def modify_bid(
        self,
        player_id: int,
        bid_id: int,
        new_blocks: List[Dict[str, float]],
    ) -> Bid:
        """
        Modify an existing bid by cancelling old and submitting new.

        Args:
            player_id: ID of player modifying bid
            bid_id: ID of bid to modify
            new_blocks: New bid blocks

        Returns:
            New Bid object

        Raises:
            ValueError: If validation fails or bid not found
        """
        # Get existing bid
        existing_bid = self.db.query(Bid).filter(Bid.id == bid_id).first()

        if not existing_bid or existing_bid.player_id != player_id:
            raise ValueError("Bid not found or does not belong to player")

        if existing_bid.status != "active":
            raise ValueError(f"Cannot modify bid with status '{existing_bid.status}'")

        # Cancel old bid and submit new one
        self.cancel_bid(player_id, bid_id)

        new_bid = self.submit_bid(
            player_id=player_id,
            generator_id=existing_bid.generator_id,
            market_type=existing_bid.market_type,
            blocks=new_blocks,
            delivery_hour=existing_bid.delivery_hour,
        )

        return new_bid

    def _validate_bid(
        self,
        player_id: int,
        generator_id: int,
        blocks: List[Dict[str, float]],
        delivery_hour: int,
    ) -> None:
        """
        Validate bid against business rules.

        Args:
            player_id: Player ID
            generator_id: Generator ID
            blocks: Bid blocks
            delivery_hour: Delivery hour

        Raises:
            ValueError: If any validation fails
        """
        # Validate blocks exist
        if not blocks or len(blocks) == 0:
            raise ValueError("Bid must contain at least one price block")

        # Validate maximum blocks
        if len(blocks) > 10:
            raise ValueError("Bid exceeds maximum of 10 blocks per bid")

        # Validate delivery hour
        if not (1 <= delivery_hour <= 24):
            raise ValueError("Delivery hour must be between 1 and 24")

        # Get generator to check capacity
        generator = self.db.query(Generator).filter(Generator.id == generator_id).first()
        if not generator:
            raise ValueError(f"Generator {generator_id} not found")

        # Validate block size and prices
        total_quantity = 0
        previous_price = -1

        for i, block in enumerate(blocks):
            # Check required fields
            if "quantity_mw" not in block or "price_eur_per_mwh" not in block:
                raise ValueError(f"Block {i} missing required fields (quantity_mw, price_eur_per_mwh)")

            quantity = block["quantity_mw"]
            price = block["price_eur_per_mwh"]

            # Validate minimum block size
            if quantity < 1:
                raise ValueError(f"Block {i}: Quantity must be at least 1 MW")

            # Validate price range
            if price < 0:
                raise ValueError(f"Block {i}: Price cannot be negative")

            if price > 500:
                raise ValueError(f"Block {i}: Price {price} exceeds maximum of €500/MWh")

            # Validate ascending price order
            if price < previous_price:
                raise ValueError(f"Blocks must be in ascending price order (block {i} violates this)")

            previous_price = price
            total_quantity += quantity

        # Validate total quantity does not exceed capacity
        if total_quantity > generator.capacity_mw:
            raise ValueError(
                f"Total bid quantity {total_quantity} MW exceeds generator capacity {generator.capacity_mw} MW"
            )
