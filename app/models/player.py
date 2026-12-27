"""Player model for game participants."""

from datetime import datetime
from sqlalchemy import Column, Integer, String, Float, ForeignKey, UniqueConstraint, DateTime
from sqlalchemy.orm import relationship

from app.db.database import Base


class Player(Base):
    """Player model - links users to games with their portfolio."""

    __tablename__ = "players"
    __table_args__ = (UniqueConstraint("game_id", "user_id", name="uq_game_user"),)

    id = Column(Integer, primary_key=True, index=True)
    game_id = Column(Integer, ForeignKey("games.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    company_name = Column(String(100), nullable=False)
    role = Column(String(20), nullable=False)
    # Roles: genco, retailer, trader, tso
    cash_balance = Column(Float, nullable=False, default=1000000.0)  # €1M starting capital
    cumulative_profit = Column(Float, nullable=False, default=0.0)
    strategy = Column(String(50), nullable=True)  # For AI players
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)

    # Relationships
    game = relationship("Game", back_populates="players")
    user = relationship("User", back_populates="players")
    generators = relationship("Generator", back_populates="player", cascade="all, delete-orphan")
    bids = relationship("Bid", back_populates="player", cascade="all, delete-orphan")
    contracts = relationship("Contract", back_populates="player", cascade="all, delete-orphan")
    transactions = relationship("Transaction", back_populates="player", cascade="all, delete-orphan")

    @property
    def username(self) -> str:
        """Username of the linked user account."""
        return self.user.username if self.user is not None else ""

    @property
    def is_ai(self) -> bool:
        """Whether this player is controlled by the AI."""
        if self.strategy:
            return True
        if self.user is not None and (self.user.username or "").startswith("ai_"):
            return True
        return False

    def __repr__(self):
        return f"<Player(id={self.id}, company='{self.company_name}', role='{self.role}', balance=€{self.cash_balance:,.2f})>"
