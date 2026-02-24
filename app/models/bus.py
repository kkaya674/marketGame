"""Bus model for network nodes."""
from sqlalchemy import Column, Integer, String, Float, ForeignKey, Index
from sqlalchemy.orm import relationship

from app.db.database import Base


class Bus(Base):
    """Bus model - represents network nodes/substations."""
    
    __tablename__ = "buses"
    __table_args__ = (
        Index('ix_buses_game_zone', 'game_id', 'zone'),
    )
    
    id = Column(Integer, primary_key=True, index=True)
    game_id = Column(Integer, ForeignKey("games.id"), nullable=False, index=True)
    name = Column(String(50), nullable=False)
    zone = Column(String(50), nullable=False)
    voltage_kv = Column(Float, nullable=False, default=400.0)
    voltage_base_pu = Column(Float, nullable=False, default=1.0)
    
    # Relationships
    game = relationship("Game", back_populates="buses")
    generators = relationship("Generator", back_populates="bus")
    loads = relationship("Load", back_populates="bus")
    lines_from = relationship("Line", foreign_keys="[Line.from_bus_id]", back_populates="from_bus")
    lines_to = relationship("Line", foreign_keys="[Line.to_bus_id]", back_populates="to_bus")
    
    def __repr__(self):
        return f"<Bus(id={self.id}, name='{self.name}', zone='{self.zone}')>"
