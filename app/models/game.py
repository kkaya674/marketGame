"""Game model for market simulation sessions."""

from datetime import datetime
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Text
from sqlalchemy.orm import relationship

from app.db.database import Base


class Game(Base):
    """Game model - represents a market simulation session."""

    __tablename__ = "games"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    status = Column(String(20), nullable=False, default="setup")
    # Status: setup, in_progress, completed
    current_turn = Column(Integer, nullable=False, default=0)
    max_turns = Column(Integer, nullable=False, default=24)
    last_processed_turn = Column(Integer, nullable=True)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    network_config = Column(Text, nullable=True)  # JSON configuration
    start_date = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    # Relationships
    creator = relationship("User", back_populates="created_games", foreign_keys=[created_by])
    players = relationship(
        "Player", back_populates="game", cascade="all, delete-orphan", order_by="Player.id"
    )
    buses = relationship("Bus", back_populates="game", cascade="all, delete-orphan")
    lines = relationship("Line", back_populates="game", cascade="all, delete-orphan")
    generators = relationship("Generator", back_populates="game", cascade="all, delete-orphan")
    loads = relationship("Load", back_populates="game", cascade="all, delete-orphan")
    bids = relationship("Bid", back_populates="game", cascade="all, delete-orphan")
    market_results = relationship(
        "MarketResult", back_populates="game", cascade="all, delete-orphan"
    )
    contracts = relationship("Contract", back_populates="game", cascade="all, delete-orphan")
    events = relationship("Event", back_populates="game", cascade="all, delete-orphan")
    transactions = relationship("Transaction", back_populates="game", cascade="all, delete-orphan")
    power_flow_results = relationship("PowerFlowResult", back_populates="game", cascade="all, delete-orphan")

    @property
    def player_count(self) -> int:
        """Number of players (human + AI) in this game."""
        return len(self.players) if self.players is not None else 0

    def __repr__(self):
        return f"<Game(id={self.id}, name='{self.name}', status='{self.status}', turn={self.current_turn}/{self.max_turns})>"
