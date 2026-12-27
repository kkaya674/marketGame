"""Tests for demand service - stochastic demand generation."""

import pytest
from sqlalchemy.orm import Session
from app.models import Game, Load, Bus
from app.services.demand_service import DemandService


@pytest.fixture
def demand_service(test_db: Session) -> DemandService:
    """Create DemandService instance with test database."""
    return DemandService(db=test_db)


class TestDemandGeneration:
    """Test stochastic demand generation."""

    def test_generate_actual_demand_basic(self, test_db: Session, demand_service: DemandService):
        """Generate actual demand from forecast with stochastic factor."""
        # Setup: Create game with loads
        game = Game(name="Test Game", max_turns=5, status="in_progress", created_by=1)
        test_db.add(game)
        test_db.flush()

        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.flush()

        # Create two loads with forecast demand
        load1 = Load(game_id=game.id, bus_id=bus.id, hour=5, turn=1,
                     demand_mw=0, demand_forecast_mw=500)
        load2 = Load(game_id=game.id, bus_id=bus.id, hour=5, turn=1,
                     demand_mw=0, demand_forecast_mw=300)
        test_db.add(load1)
        test_db.add(load2)
        test_db.commit()

        # Act: Generate actual demand
        actual_demand = demand_service.generate_actual_demand(game_id=game.id, turn=1, hour=5)

        # Assert: Actual demand is within reasonable bounds
        total_forecast = 800  # 500 + 300
        min_demand = total_forecast * 0.80  # -20%
        max_demand = total_forecast * 1.20  # +20%

        assert min_demand <= actual_demand <= max_demand
        assert actual_demand > 0

    def test_stochastic_variation_bounds(self, test_db: Session, demand_service: DemandService):
        """Actual demand should be forecast ±20% (clipped from N(0, 0.10))."""
        # Setup
        game = Game(name="Test Game", max_turns=5, status="in_progress", created_by=1)
        test_db.add(game)
        test_db.flush()

        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.flush()

        load = Load(game_id=game.id, bus_id=bus.id, hour=10, turn=2,
                    demand_mw=0, demand_forecast_mw=1000)
        test_db.add(load)
        test_db.commit()

        # Act: Generate multiple demands (at least 10 samples)
        demands = []
        for i in range(10):
            demand = demand_service.generate_actual_demand(
                game_id=game.id, turn=2, hour=10
            )
            demands.append(demand)

        # Assert: All inside bounds, some variation
        forecast = 1000
        for demand in demands:
            assert forecast * 0.80 - 1e-6 <= demand <= forecast * 1.20 + 1e-6

        # There should be some variation (not all identical)
        assert len(set(demands)) > 1, "Demand should vary between samples"

    def test_zero_forecast_demand(self, test_db: Session, demand_service: DemandService):
        """Handle zero or near-zero forecast demand."""
        # Setup
        game = Game(name="Test Game", max_turns=5, status="in_progress", created_by=1)
        test_db.add(game)
        test_db.flush()

        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.flush()

        # Very low demand
        load = Load(game_id=game.id, bus_id=bus.id, hour=3, turn=1,
                    demand_mw=0, demand_forecast_mw=10)
        test_db.add(load)
        test_db.commit()

        # Act: Generate actual demand
        actual_demand = demand_service.generate_actual_demand(game_id=game.id, turn=1, hour=3)

        # Assert: Non-negative, within bounds
        assert 0 <= actual_demand <= 12  # 10 * 1.20
