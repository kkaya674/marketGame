"""Generator model for power plants."""
from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime
from sqlalchemy.orm import relationship
from datetime import datetime

from app.db.database import Base


class Generator(Base):
    """Generator model - represents power generation assets."""
    
    __tablename__ = "generators"
    
    id = Column(Integer, primary_key=True, index=True)
    game_id = Column(Integer, ForeignKey("games.id"), nullable=False, index=True)
    player_id = Column(Integer, ForeignKey("players.id"), nullable=False, index=True)
    name = Column(String(100), nullable=False)
    gen_type = Column(String(20), nullable=False)
    # Gen types: Coal, Nuclear, Gas, Wind, Solar, Hydro, BESS
    capacity_mw = Column(Float, nullable=False)
    bus_id = Column(Integer, ForeignKey("buses.id"), nullable=False)
    marginal_cost = Column(Float, nullable=False)  # €/MWh
    startup_cost = Column(Float, nullable=False, default=0.0)  # €
    co2_ton_per_mwh = Column(Float, nullable=False, default=0.0)
    availability = Column(Float, nullable=False, default=1.0)  # 0.0 to 1.0
    max_ramp_rate = Column(Float, nullable=True)  # MW/min
    min_stable_generation = Column(Float, nullable=True)  # MW
    status = Column(String(20), nullable=False, default="online")
    # Status: online, offline, retired, under_construction
    maintenance_end_turn = Column(Integer, nullable=True)
    investment_turn = Column(Integer, nullable=True)
    capex = Column(Float, nullable=True)  # €
    expected_lifetime = Column(Integer, nullable=True)  # turns
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    
    # Relationships
    game = relationship("Game", back_populates="generators")
    player = relationship("Player", back_populates="generators")
    bus = relationship("Bus", back_populates="generators")
    bids = relationship("Bid", back_populates="generator", cascade="all, delete-orphan")
    
    def __repr__(self):
        return f"<Generator(id={self.id}, name='{self.name}', type='{self.gen_type}', capacity={self.capacity_mw}MW)>"
