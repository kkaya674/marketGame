"""Contract model for financial instruments."""
from sqlalchemy import Column, Integer, String, Float, ForeignKey
from sqlalchemy.orm import relationship

from app.db.database import Base


class Contract(Base):
    """Contract model - represents financial instruments and agreements."""
    
    __tablename__ = "contracts"
    
    id = Column(Integer, primary_key=True, index=True)
    game_id = Column(Integer, ForeignKey("games.id"), nullable=False, index=True)
    player_id = Column(Integer, ForeignKey("players.id"), nullable=False, index=True)
    contract_type = Column(String(20), nullable=False)
    # Contract types: forward_swap, ftr, ppa, capacity, cap_floor, carbon, rec
    asset_id = Column(Integer, nullable=True)  # Related generator or other asset
    counterparty = Column(String(100), nullable=True)  # Other player or "market"
    quantity = Column(Float, nullable=False)  # MW, MWh, or tons depending on type
    strike_price = Column(Float, nullable=False)  # €/MWh or €/ton
    start_turn = Column(Integer, nullable=False)
    end_turn = Column(Integer, nullable=False)
    status = Column(String(20), nullable=False, default="active")
    # Status: active, expired, defaulted
    settlement_amount = Column(Float, nullable=True, default=0.0)  # €
    
    # Relationships
    game = relationship("Game", back_populates="contracts")
    player = relationship("Player", back_populates="contracts")
    
    def __repr__(self):
        return f"<Contract(id={self.id}, type='{self.contract_type}', qty={self.quantity}, price=€{self.strike_price})>"
