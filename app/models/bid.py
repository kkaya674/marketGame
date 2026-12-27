"""Bid model for market offers."""

import json
from datetime import datetime
from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime, Text
from sqlalchemy.orm import relationship

from app.db.database import Base


class Bid(Base):
    """Bid model - represents market offers from players."""

    __tablename__ = "bids"

    id = Column(Integer, primary_key=True, index=True)
    game_id = Column(Integer, ForeignKey("games.id"), nullable=False, index=True)
    player_id = Column(Integer, ForeignKey("players.id"), nullable=False, index=True)
    turn = Column(Integer, nullable=True, index=True)  # Game turn this bid belongs to
    generator_id = Column(Integer, ForeignKey("generators.id"), nullable=True)
    market_type = Column(String(20), nullable=False)
    # Market types: day_ahead, intraday, fcr, afrr, mfrr
    delivery_start = Column(Integer, nullable=False)  # Delivery hour (1-24 for day_ahead)
    delivery_end = Column(Integer, nullable=False)  # Delivery hour (1-24 for day_ahead)
    quantity_mw = Column(Float, nullable=True)  # Single-block bids
    price_eur_per_mwh = Column(Float, nullable=True)  # Single-block bids
    bid_blocks = Column(Text, nullable=True)  # JSON for multi-block bids
    status = Column(String(20), nullable=False, default="submitted")
    # Status: submitted, accepted, rejected, cancelled, partially_filled
    accepted_quantity = Column(Float, nullable=True, default=0.0)
    submitted_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    # Relationships
    game = relationship("Game", back_populates="bids")
    player = relationship("Player", back_populates="bids")
    generator = relationship("Generator", back_populates="bids")

    @property
    def delivery_hour(self) -> int:
        """Delivery hour for day-ahead bids (1..24)."""
        return int(self.delivery_end or self.delivery_start or 0)

    @property
    def bid_blocks_list(self) -> list:
        """Return deserialized bid blocks for multi-block bids."""
        if self.bid_blocks:
            return json.loads(self.bid_blocks)
        return []

    def __repr__(self):
        qty = self.quantity_mw if self.quantity_mw else "multi-block"
        price = self.price_eur_per_mwh if self.price_eur_per_mwh else "variable"
        return f"<Bid(id={self.id}, type='{self.market_type}', qty={qty}MW, price=€{price}/MWh, status='{self.status}')>"
