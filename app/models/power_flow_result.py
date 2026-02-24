"""Power flow result model for storing AC/DC power flow analysis results."""

import json
from datetime import datetime
from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime, Text
from sqlalchemy.orm import relationship

from app.db.database import Base


class PowerFlowResult(Base):
    """Power flow result model - stores bus voltages, line flows, and loss data."""

    __tablename__ = "power_flow_results"

    id = Column(Integer, primary_key=True, index=True)
    game_id = Column(Integer, ForeignKey("games.id"), nullable=False, index=True)
    turn = Column(Integer, nullable=False, index=True)
    hour = Column(Integer, nullable=False, index=True)
    
    # Power flow results (JSON serialized)
    bus_voltages = Column(Text, nullable=False)  # JSON: {bus_id: voltage_pu}
    line_flows = Column(Text, nullable=False)    # JSON: {line_id: flow_mw}
    line_loadings = Column(Text, nullable=True)  # JSON: {line_id: loading_percent}
    
    # Loss data
    total_loss_mw = Column(Float, nullable=False, default=0.0)
    loss_allocation = Column(Text, nullable=True)  # JSON: {generator_id: loss_share_mw}
    
    # Network status
    converged = Column(String(20), nullable=False, default="success")  # success, diverged, infeasible
    iteration_count = Column(Integer, nullable=True)
    max_voltage_violation = Column(Float, nullable=True)  # Worst voltage deviation from 1.0 p.u.
    
    # Metadata
    solver_type = Column(String(50), nullable=False, default="AC")  # AC, DC, or other
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    # Relationships
    game = relationship("Game", back_populates="power_flow_results")

    @property
    def bus_voltages_dict(self) -> dict:
        """Return deserialized bus voltages."""
        try:
            return json.loads(self.bus_voltages) if self.bus_voltages else {}
        except:
            return {}

    @property
    def line_flows_dict(self) -> dict:
        """Return deserialized line flows."""
        try:
            return json.loads(self.line_flows) if self.line_flows else {}
        except:
            return {}

    @property
    def line_loadings_dict(self) -> dict:
        """Return deserialized line loadings."""
        try:
            return json.loads(self.line_loadings) if self.line_loadings else {}
        except:
            return {}

    @property
    def loss_allocation_dict(self) -> dict:
        """Return deserialized loss allocation."""
        try:
            return json.loads(self.loss_allocation) if self.loss_allocation else {}
        except:
            return {}

    def __repr__(self):
        return f"<PowerFlowResult(game_id={self.game_id}, turn={self.turn}, hour={self.hour}, converged='{self.converged}', loss={self.total_loss_mw:.1f}MW)>"
