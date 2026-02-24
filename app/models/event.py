"""Event model for game events."""
from sqlalchemy import Column, Integer, String, ForeignKey, Text
from sqlalchemy.orm import relationship

from app.db.database import Base


class Event(Base):
    """Event model - represents stochastic events in the game."""
    
    __tablename__ = "events"
    
    id = Column(Integer, primary_key=True, index=True)
    game_id = Column(Integer, ForeignKey("games.id"), nullable=False, index=True)
    turn = Column(Integer, nullable=False)
    event_type = Column(String(30), nullable=False)
    # Event types: outage, demand_shock, price_spike, policy_change, weather_extreme
    severity = Column(String(20), nullable=False)
    # Severity: low, medium, high, critical
    affected_asset_id = Column(Integer, nullable=True)  # Generator, line, or bus ID
    description = Column(Text, nullable=False)
    impact_data = Column(Text, nullable=True)  # JSON: detailed impact information
    
    # Relationships
    game = relationship("Game", back_populates="events")
    
    def __repr__(self):
        return f"<Event(id={self.id}, turn={self.turn}, type='{self.event_type}', severity='{self.severity}')>"
