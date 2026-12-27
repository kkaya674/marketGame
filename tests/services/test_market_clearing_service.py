"""Tests for market clearing service - merit order dispatch."""

import pytest
from sqlalchemy.orm import Session
from datetime import datetime
from app.models import (
    Game, Player, Generator, Bus, Bid, Load, User, MarketResult
)
from app.services.market_clearing_service import MarketClearingService
from app.services.demand_service import DemandService


@pytest.fixture
def market_clearing_service(test_db: Session) -> MarketClearingService:
    """Create MarketClearingService instance with test database."""
    demand_service = DemandService(db=test_db)
    return MarketClearingService(db=test_db, demand_service=demand_service)


class TestMarketClearing:
    """Test market clearing algorithm and bid acceptance."""

    def test_simple_merit_order(self, test_db: Session, market_clearing_service: MarketClearingService):
        """Simple merit order: cheapest bids accepted first."""
        # Setup: Create game with players, generators, bids, and loads
        game = Game(name="Test Game", max_turns=5, status="in_progress", created_by=1)
        test_db.add(game)
        test_db.flush()

        # Create user and players
        user1 = User(username="user1", email="user1@test.com", hashed_password="hash")
        user2 = User(username="user2", email="user2@test.com", hashed_password="hash")
        test_db.add(user1)
        test_db.add(user2)
        test_db.flush()

        player1 = Player(game_id=game.id, user_id=user1.id, company_name="Company A",
                        role="genco", cash_balance=1000000)
        player2 = Player(game_id=game.id, user_id=user2.id, company_name="Company B",
                        role="genco", cash_balance=1000000)
        test_db.add(player1)
        test_db.add(player2)
        test_db.flush()

        # Create buses and generators
        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.flush()

        gen1 = Generator(game_id=game.id, bus_id=bus.id, player_id=player1.id,
                        name="Gen1", gen_type="Coal", capacity_mw=100, marginal_cost=40)
        gen2 = Generator(game_id=game.id, bus_id=bus.id, player_id=player2.id,
                        name="Gen2", gen_type="Gas", capacity_mw=100, marginal_cost=30)
        test_db.add(gen1)
        test_db.add(gen2)
        test_db.flush()

        # Create bids (Gen2 cheaper, should be accepted first)
        bid1 = Bid(game_id=game.id, player_id=player1.id, generator_id=gen1.id,
                  market_type="day_ahead", delivery_start=5, delivery_end=5,
                  bid_blocks='[{"quantity_mw": 50, "price_eur_per_mwh": 40}]',
                  status="active")
        bid2 = Bid(game_id=game.id, player_id=player2.id, generator_id=gen2.id,
                  market_type="day_ahead", delivery_start=5, delivery_end=5,
                  bid_blocks='[{"quantity_mw": 50, "price_eur_per_mwh": 30}]',
                  status="active")
        test_db.add(bid1)
        test_db.add(bid2)
        test_db.flush()

        # Create load (forecast 70 MW: actual 56-84 MW, so both 50 MW bids are needed)
        load = Load(game_id=game.id, bus_id=bus.id, hour=5, turn=1,
                   demand_mw=0, demand_forecast_mw=70)
        test_db.add(load)
        test_db.commit()

        # Act: Clear market
        result = market_clearing_service.clear_day_ahead_market(
            game_id=game.id, turn=1, hour=5
        )

        # Assert: Cheaper bid (Gen2) fully accepted, second bid partially
        assert result is not None
        # MCP = price of marginal (highest-accepted) bid = Gen1's price since both are needed
        assert result.clearing_price == 40  # Marginal bid (Gen1) @ 40€/MWh
        assert result.demand_actual > 0

        # Refresh to get updated bids
        test_db.refresh(bid1)
        test_db.refresh(bid2)

        # Gen2 (cheaper) should be fully accepted first
        assert bid2.accepted_quantity > 0
        # Gen1 (expensive) should be partially accepted for remaining demand
        assert bid1.accepted_quantity > 0
        # Total accepted should approximate actual demand
        assert abs((bid1.accepted_quantity + bid2.accepted_quantity) - result.demand_actual) < 0.01

    def test_market_clearing_price_extraction(self, test_db: Session, market_clearing_service: MarketClearingService):
        """Market clearing price should equal marginal (highest accepted) bid price."""
        pass  # Placeholder - detailed implementation

    def test_zero_bids_handling(self, test_db: Session, market_clearing_service: MarketClearingService):
        """Handle case with zero bids - market should not clear."""
        pass  # Placeholder

    def test_capacity_constraint_enforcement(self, test_db: Session, market_clearing_service: MarketClearingService):
        """Bids accepted should never exceed generator capacity."""
        pass  # Placeholder
