"""Line model for transmission connections."""
from sqlalchemy import Column, Integer, String, Float, ForeignKey
from sqlalchemy.orm import relationship

from app.db.database import Base


class Line(Base):
    """Line model - represents transmission lines between buses."""
    
    __tablename__ = "lines"
    
    id = Column(Integer, primary_key=True, index=True)
    game_id = Column(Integer, ForeignKey("games.id"), nullable=False, index=True)
    name = Column(String(50), nullable=False)
    from_bus_id = Column(Integer, ForeignKey("buses.id"), nullable=False)
    to_bus_id = Column(Integer, ForeignKey("buses.id"), nullable=False)
    length_km = Column(Float, nullable=False)
    r_ohm_per_km = Column(Float, nullable=False, default=0.1)
    x_ohm_per_km = Column(Float, nullable=False, default=0.3)
    max_capacity_mva = Column(Float, nullable=False)
    max_current_ka = Column(Float, nullable=False, default=1.0)
    status = Column(String(20), nullable=False, default="online")
    # Status: online, offline
    failure_end_turn = Column(Integer, nullable=True)
    
    # Relationships
    game = relationship("Game", back_populates="lines")
    from_bus = relationship("Bus", foreign_keys=[from_bus_id], back_populates="lines_from")
    to_bus = relationship("Bus", foreign_keys=[to_bus_id], back_populates="lines_to")
    
    def __repr__(self):
        return f"<Line(id={self.id}, name='{self.name}', from={self.from_bus_id}, to={self.to_bus_id}, status='{self.status}')>"
