"""Demand service for stochastic electricity demand generation."""

import numpy as np
from sqlalchemy.orm import Session

from app.models import Load


class DemandService:
    """Service for generating stochastic demand variations."""

    def __init__(self, db: Session):
        """Initialize with database session."""
        self.db = db

    def generate_actual_demand(
        self, game_id: int, turn: int, hour: int, commit: bool = True
    ) -> float:
        """Generate actual demand from forecast with stochastic variation.

        The stochastic factor follows N(0, 0.10) and is clamped to ±20% bounds.

        Args:
            game_id: Game ID
            turn: Game turn (1..max_turns)
            hour: Delivery hour (1..24)
            commit: Commit the transaction (False when called inside a turn transaction)

        Returns:
            Total actual demand in MW

        Raises:
            ValueError: If no loads found for game/turn/hour
        """
        if not (1 <= hour <= 24):
            raise ValueError("Hour must be between 1 and 24")

        loads = (
            self.db.query(Load)
            .filter(Load.game_id == game_id, Load.turn == turn, Load.hour == hour)
            .all()
        )
        total_forecast = sum(load.demand_forecast_mw or 0.0 for load in loads)
        if not loads or total_forecast <= 0:
            raise ValueError(
                f"No forecast demand found for game={game_id}, turn={turn}, hour={hour}"
            )

        # Stochastic factor: N(0, 0.10), clipped to ±20%
        stochastic_factor = float(np.random.normal(loc=0.0, scale=0.10))
        stochastic_factor = max(-0.20, min(0.20, stochastic_factor))

        actual_demand = max(0.0, total_forecast * (1.0 + stochastic_factor))

        # Allocate actual demand to each load proportionally to its forecast.
        for load in loads:
            load.demand_mw = actual_demand * ((load.demand_forecast_mw or 0.0) / total_forecast)

        if commit:
            self.db.commit()
        else:
            self.db.flush()

        return actual_demand
