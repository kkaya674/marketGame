"""Load model for electricity demand."""
from sqlalchemy import Column, Integer, Float, ForeignKey, Index
from sqlalchemy.orm import relationship

from app.db.database import Base


class Load(Base):
    """Load model - represents electricity demand at network nodes."""
    
    __tablename__ = "loads"
    __table_args__ = (
        Index('ix_loads_game_hour', 'game_id', 'hour'),
    )
    
    id = Column(Integer, primary_key=True, index=True)
    game_id = Column(Integer, ForeignKey("games.id"), nullable=False, index=True)
    bus_id = Column(Integer, ForeignKey("buses.id"), nullable=False)
    hour = Column(Integer, nullable=False)  # Hour of the day (0-23)
    turn = Column(Integer, nullable=False, default=0)  # Game turn
    demand_mw = Column(Float, nullable=False)  # Actual demand
    demand_forecast_mw = Column(Float, nullable=False)  # Forecasted demand
    
    # Relationships
    game = relationship("Game", back_populates="loads")
    bus = relationship("Bus", back_populates="loads")
    
    def __repr__(self):
        return f"<Load(id={self.id}, bus_id={self.bus_id}, hour={self.hour}, demand={self.demand_mw}MW)>"
