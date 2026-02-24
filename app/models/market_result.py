"""MarketResult model for clearing outcomes."""
from sqlalchemy import Column, Integer, String, Float, ForeignKey, Index, Text
from sqlalchemy.orm import relationship

from app.db.database import Base


class MarketResult(Base):
    """MarketResult model - stores market clearing outcomes."""
    
    __tablename__ = "market_results"
    __table_args__ = (
        Index('ix_market_results_game_turn_hour', 'game_id', 'turn', 'hour'),
    )
    
    id = Column(Integer, primary_key=True, index=True)
    game_id = Column(Integer, ForeignKey("games.id"), nullable=False, index=True)
    turn = Column(Integer, nullable=False)
    hour = Column(Integer, nullable=False)  # Hour of the day (0-23)
    market_type = Column(String(20), nullable=False, default="day_ahead")
    clearing_price = Column(Float, nullable=False)  # €/MWh
    demand_forecast = Column(Float, nullable=False)  # MW
    demand_actual = Column(Float, nullable=True)  # MW (actual realized demand)
    total_accepted_generation = Column(Float, nullable=False)  # MW
    nodal_prices = Column(Text, nullable=True)  # JSON: {bus_id: price}
    line_loadings = Column(Text, nullable=True)  # JSON: {line_id: loading_pct}
    congestion_status = Column(Text, nullable=True)  # JSON: congestion details
    transmission_loss_mw = Column(Float, nullable=True, default=0.0)
    
    # Relationships
    game = relationship("Game", back_populates="market_results")
    
    def __repr__(self):
        return f"<MarketResult(id={self.id}, turn={self.turn}, hour={self.hour}, price=€{self.clearing_price}/MWh)>"
