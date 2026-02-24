"""Transaction model for financial audit trail."""

from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime, Text
from sqlalchemy.orm import relationship
from datetime import datetime

from app.db.database import Base


class Transaction(Base):
    """Transaction model - records all financial events for audit trail."""

    __tablename__ = "transactions"

    id = Column(Integer, primary_key=True, index=True)
    game_id = Column(Integer, ForeignKey("games.id"), nullable=False, index=True)
    player_id = Column(Integer, ForeignKey("players.id"), nullable=False, index=True)
    turn = Column(Integer, nullable=False)
    hour = Column(Integer, nullable=False)
    transaction_type = Column(String(50), nullable=False)
    # Types: market_revenue, variable_cost, fixed_cost, startup_cost, other
    amount = Column(Float, nullable=False)  # € (can be positive or negative)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    # Relationships
    game = relationship("Game", back_populates="transactions")
    player = relationship("Player", back_populates="transactions")

    def __repr__(self):
        return f"<Transaction(id={self.id}, type='{self.transaction_type}', amount=€{self.amount})>"
