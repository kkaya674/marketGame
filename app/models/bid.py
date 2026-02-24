"""Bid model for market offers."""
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
    generator_id = Column(Integer, ForeignKey("generators.id"), nullable=True)
    market_type = Column(String(20), nullable=False)
    # Market types: day_ahead, intraday, fcr, afrr, mfrr
    delivery_start = Column(Integer, nullable=False)  # Hour or turn
    delivery_end = Column(Integer, nullable=False)  # Hour or turn
    quantity_mw = Column(Float, nullable=False)
    price_eur_per_mwh = Column(Float, nullable=False)
    bid_blocks = Column(Text, nullable=True)  # JSON for multi-block bids
    status = Column(String(20), nullable=False, default="submitted")
    # Status: submitted, accepted, rejected, cancelled, partially_filled
    accepted_quantity = Column(Float, nullable=True, default=0.0)
    submitted_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    
    # Relationships
    game = relationship("Game", back_populates="bids")
    player = relationship("Player", back_populates="bids")
    generator = relationship("Generator", back_populates="bids")
    
    def __repr__(self):
        return f"<Bid(id={self.id}, type='{self.market_type}', qty={self.quantity_mw}MW, price=€{self.price_eur_per_mwh}/MWh, status='{self.status}')>"
