"""Demand service for stochastic electricity demand generation."""

import numpy as np
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.models import Load


class DemandService:
    """Service for generating stochastic demand variations."""

    def __init__(self, db: Session):
        """Initialize with database session."""
        self.db = db

    def generate_actual_demand(self, game_id: int, turn: int, hour: int) -> float:
        """
        Generate actual demand from forecast with stochastic variation.

        The stochastic factor follows N(0, 0.10) and is clamped to ±20% bounds.
        This represents uncertainty in day-ahead demand (weather, events, etc.)

        Args:
            game_id: Game ID
            turn: Game turn (maps to hour for day-ahead market)
            hour: Delivery hour (1-24)

        Returns:
            Total actual demand in MW

        Raises:
            ValueError: If no loads found for game/turn/hour
        """
        # Fetch total forecast demand for this turn/hour
        total_forecast = self.db.query(func.sum(Load.demand_forecast_mw)).filter(
            Load.game_id == game_id,
            Load.turn == turn,
            Load.hour == hour,
        ).scalar()

        if total_forecast is None or total_forecast == 0:
            raise ValueError(f"No forecast demand found for game={game_id}, turn={turn}, hour={hour}")

        # Generate stochastic factor: N(0, 0.10), clipped to ±20%
        stochastic_factor = np.random.normal(loc=0.0, scale=0.10)
        stochastic_factor = np.clip(stochastic_factor, a_min=-0.20, a_max=0.20)

        # Calculate actual demand
        actual_demand = total_forecast * (1.0 + stochastic_factor)

        # Update all loads with actual demand (proportional to forecast)
        loads = self.db.query(Load).filter(
            Load.game_id == game_id,
            Load.turn == turn,
            Load.hour == hour,
        ).all()

        for load in loads:
            # Proportional allocation: actual_demand × (load.forecast / total_forecast)
            load.demand_mw = actual_demand * (load.demand_forecast_mw / total_forecast)

        self.db.commit()

        return actual_demand
