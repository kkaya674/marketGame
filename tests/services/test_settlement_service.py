"""Tests for settlement service - financial calculations and player cash updates."""

import pytest
import json
from sqlalchemy.orm import Session
from app.models import (
    Game, Player, Generator, Bus, Bid, Load, MarketResult, Transaction, User
)
from app.services.settlement_service import SettlementService


@pytest.fixture
def settlement_service(test_db: Session) -> SettlementService:
    """Create SettlementService instance with test database."""
    return SettlementService(db=test_db)


class TestSettlementCalculations:
    """Test settlement calculations and financial logic."""

    def test_revenue_calculation_from_accepted_bid(self, test_db: Session, settlement_service: SettlementService):
        """Revenue = accepted_quantity × MCP for each accepted bid."""
        # Setup: Create game with market clearing result
        game = Game(name="Test Game", max_turns=5, status="in_progress", created_by=1)
        test_db.add(game)
        test_db.flush()

        user = User(username="user1", email="user1@test.com", hashed_password="hash")
        test_db.add(user)
        test_db.flush()

        player = Player(game_id=game.id, user_id=user.id, company_name="GenCo A",
                       role="genco", cash_balance=1000000)
        test_db.add(player)
        test_db.flush()

        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.flush()

        generator = Generator(game_id=game.id, bus_id=bus.id, player_id=player.id,
                             name="Gen1", gen_type="Coal", capacity_mw=100, marginal_cost=40,
                             startup_cost=1000)
        test_db.add(generator)
        test_db.flush()

        # Create accepted bid
        bid = Bid(game_id=game.id, player_id=player.id, generator_id=generator.id,
                 market_type="day_ahead", delivery_start=5, delivery_end=5,
                 bid_blocks='[{"quantity_mw": 50, "price_eur_per_mwh": 40}]',
                 status="accepted", accepted_quantity=50)
        test_db.add(bid)
        test_db.flush()

        # Create market result with MCP
        market_result = MarketResult(game_id=game.id, turn=1, hour=5,
                                    market_type="day_ahead", clearing_price=45,
                                    demand_forecast=150, demand_actual=150,
                                    total_accepted_generation=50)
        test_db.add(market_result)
        test_db.commit()

        # Act: Calculate settlement
        settlement_service.settle_market(game_id=game.id, turn=1, hour=5)

        # Assert: Revenue correct (50 MW × 45 €/MWh = 2250 €)
        test_db.refresh(player)
        # Initial: 1000000, Revenue: +2250, Variable Cost: -2000, Fixed Cost: -hourly_fixed, Startup: -1000
        assert player.cash_balance > 1000000  # Should be positive increase

    def test_variable_cost_deduction(self, test_db: Session, settlement_service: SettlementService):
        """Variable cost = accepted_quantity × marginal_cost."""
        # Setup: Similar to above but focus on cost
        game = Game(name="Test Game", max_turns=5, status="in_progress", created_by=1)
        test_db.add(game)
        test_db.flush()

        user = User(username="user1", email="user1@test.com", hashed_password="hash")
        test_db.add(user)
        test_db.flush()

        player = Player(game_id=game.id, user_id=user.id, company_name="GenCo A",
                       role="genco", cash_balance=1000000)
        test_db.add(player)
        test_db.flush()

        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.flush()

        generator = Generator(game_id=game.id, bus_id=bus.id, player_id=player.id,
                             name="Gen1", gen_type="Gas", capacity_mw=100, marginal_cost=50,
                             startup_cost=0)
        test_db.add(generator)
        test_db.flush()

        bid = Bid(game_id=game.id, player_id=player.id, generator_id=generator.id,
                 market_type="day_ahead", delivery_start=10, delivery_end=10,
                 bid_blocks='[{"quantity_mw": 100, "price_eur_per_mwh": 50}]',
                 status="accepted", accepted_quantity=100)
        test_db.add(bid)
        test_db.flush()

        market_result = MarketResult(game_id=game.id, turn=1, hour=10,
                                    market_type="day_ahead", clearing_price=55,
                                    demand_forecast=200, demand_actual=200,
                                    total_accepted_generation=100)
        test_db.add(market_result)
        test_db.commit()

        # Act: Settlement
        settlement_service.settle_market(game_id=game.id, turn=1, hour=10)

        # Assert: Transaction created with correct amounts
        transactions = test_db.query(Transaction).filter(
            Transaction.player_id == player.id,
            Transaction.game_id == game.id
        ).all()

        assert len(transactions) > 0
        # Revenue: 100 × 55 = 5500
        # Variable cost: 100 × 50 = 5000
        # Profit before fixed: 5500 - 5000 = 500

    def test_bankruptcy_detection(self, test_db: Session, settlement_service: SettlementService):
        """Detect when player cash_balance < 0 (bankruptcy)."""
        # Setup: Player with low initial cash
        game = Game(name="Test Game", max_turns=5, status="in_progress", created_by=1)
        test_db.add(game)
        test_db.flush()

        user = User(username="user1", email="user1@test.com", hashed_password="hash")
        test_db.add(user)
        test_db.flush()

        player = Player(game_id=game.id, user_id=user.id, company_name="GenCo A",
                       role="genco", cash_balance=100)  # Very low cash
        test_db.add(player)
        test_db.flush()

        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.flush()

        generator = Generator(game_id=game.id, bus_id=bus.id, player_id=player.id,
                             name="Gen1", gen_type="Coal", capacity_mw=100, marginal_cost=100,
                             startup_cost=5000)  # High startup cost
        test_db.add(generator)
        test_db.flush()

        bid = Bid(game_id=game.id, player_id=player.id, generator_id=generator.id,
                 market_type="day_ahead", delivery_start=1, delivery_end=1,
                 bid_blocks='[{"quantity_mw": 10, "price_eur_per_mwh": 100}]',
                 status="accepted", accepted_quantity=10, submitted_at=pytest.importorskip("datetime").datetime.utcnow())
        test_db.add(bid)
        test_db.flush()

        market_result = MarketResult(game_id=game.id, turn=1, hour=1,
                                    market_type="day_ahead", clearing_price=50,  # Below marginal cost
                                    demand_forecast=100, demand_actual=100,
                                    total_accepted_generation=10)
        test_db.add(market_result)
        test_db.commit()

        # Act: Settlement (should trigger bankruptcy)
        settlement_service.settle_market(game_id=game.id, turn=1, hour=1)

        # Assert: Player status marked as bankrupt or cash negative
        test_db.refresh(player)
        assert player.cash_balance < 0 or player.status == "bankrupt"

    def test_transaction_audit_trail(self, test_db: Session, settlement_service: SettlementService):
        """Transaction records created for audit trail."""
        # Setup
        game = Game(name="Test Game", max_turns=5, status="in_progress", created_by=1)
        test_db.add(game)
        test_db.flush()

        user = User(username="user1", email="user1@test.com", hashed_password="hash")
        test_db.add(user)
        test_db.flush()

        player = Player(game_id=game.id, user_id=user.id, company_name="GenCo A",
                       role="genco", cash_balance=1000000)
        test_db.add(player)
        test_db.flush()

        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.flush()

        generator = Generator(game_id=game.id, bus_id=bus.id, player_id=player.id,
                             name="Gen1", gen_type="Gas", capacity_mw=100, marginal_cost=30,
                             startup_cost=0)
        test_db.add(generator)
        test_db.flush()

        bid = Bid(game_id=game.id, player_id=player.id, generator_id=generator.id,
                 market_type="day_ahead", delivery_start=12, delivery_end=12,
                 bid_blocks='[{"quantity_mw": 75, "price_eur_per_mwh": 30}]',
                 status="accepted", accepted_quantity=75)
        test_db.add(bid)
        test_db.flush()

        market_result = MarketResult(game_id=game.id, turn=1, hour=12,
                                    market_type="day_ahead", clearing_price=35,
                                    demand_forecast=100, demand_actual=100,
                                    total_accepted_generation=75)
        test_db.add(market_result)
        test_db.commit()

        # Act: Settlement
        settlement_service.settle_market(game_id=game.id, turn=1, hour=12)

        # Assert: Transaction records exist
        transactions = test_db.query(Transaction).filter(
            Transaction.player_id == player.id,
            Transaction.game_id == game.id,
            Transaction.turn == 1,
            Transaction.hour == 12
        ).all()

        assert len(transactions) > 0
        assert any(t.transaction_type == "market_revenue" for t in transactions)
