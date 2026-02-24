"""Tests for analytics service - market data aggregation and reporting."""

import pytest
from sqlalchemy.orm import Session
from app.models import (
    Game, Player, Generator, Bus, Bid, MarketResult, Transaction, Load, User
)
from app.services.analytics_service import AnalyticsService


@pytest.fixture
def analytics_service(test_db: Session) -> AnalyticsService:
    """Create AnalyticsService instance with test database."""
    return AnalyticsService(db=test_db)


@pytest.fixture
def game_with_history(test_db: Session):
    """Create a game with multiple turns and market data history."""
    # Create game
    game = Game(name="Analytics Test Game", max_turns=5, status="in_progress", created_by=1, current_turn=2)
    test_db.add(game)
    test_db.flush()

    # Create users and players
    user1 = User(username="player1", email="p1@test.com", hashed_password="hash1")
    user2 = User(username="player2", email="p2@test.com", hashed_password="hash2")
    test_db.add_all([user1, user2])
    test_db.flush()

    player1 = Player(game_id=game.id, user_id=user1.id, company_name="GenCo A", role="genco", 
                    cash_balance=950000, cumulative_profit=50000)
    player2 = Player(game_id=game.id, user_id=user2.id, company_name="GenCo B", role="genco",
                    cash_balance=980000, cumulative_profit=20000)
    test_db.add_all([player1, player2])
    test_db.flush()

    # Create bus and generators
    bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
    test_db.add(bus)
    test_db.flush()

    gen1 = Generator(game_id=game.id, bus_id=bus.id, player_id=player1.id,
                    name="Coal-1", gen_type="Coal", capacity_mw=100, marginal_cost=30, startup_cost=500)
    gen2 = Generator(game_id=game.id, bus_id=bus.id, player_id=player2.id,
                    name="Gas-1", gen_type="Gas", capacity_mw=80, marginal_cost=50, startup_cost=200)
    test_db.add_all([gen1, gen2])
    test_db.flush()

    # Create loads for multiple hours
    for hour in range(24):
        load = Load(game_id=game.id, bus_id=bus.id, hour=hour, turn=0,
                   demand_mw=120, demand_forecast_mw=120)
        test_db.add(load)
    test_db.flush()

    # Create market results for turn 0
    for hour in [0, 6, 12, 18]:
        result = MarketResult(game_id=game.id, turn=0, hour=hour, market_type="day_ahead",
                             clearing_price=35, demand_forecast=240, demand_actual=240,
                             total_accepted_generation=240)
        test_db.add(result)
    test_db.flush()

    # Create market results for turn 1
    for hour in [0, 6, 12, 18]:
        result = MarketResult(game_id=game.id, turn=1, hour=hour, market_type="day_ahead",
                             clearing_price=40, demand_forecast=240, demand_actual=250,
                             total_accepted_generation=250)
        test_db.add(result)
    test_db.flush()

    # Create bids for history
    for turn in [0, 1]:
        for hour in [0, 6, 12, 18]:
            bid1 = Bid(game_id=game.id, player_id=player1.id, generator_id=gen1.id,
                      market_type="day_ahead", delivery_start=hour, delivery_end=hour,
                      bid_blocks='[{"quantity_mw": 100, "price_eur_per_mwh": 30}]',
                      status="accepted", accepted_quantity=100)
            bid2 = Bid(game_id=game.id, player_id=player2.id, generator_id=gen2.id,
                      market_type="day_ahead", delivery_start=hour, delivery_end=hour,
                      bid_blocks='[{"quantity_mw": 80, "price_eur_per_mwh": 50}]',
                      status="accepted", accepted_quantity=80 if turn == 0 else 70)
            test_db.add_all([bid1, bid2])
    test_db.flush()

    # Create transactions for turn 0
    for hour in [0, 6, 12, 18]:
        # Player1 revenue: 100 MW × 35 €/MWh (turn 0) or 40 €/MWh (turn 1)
        trans_revenue = Transaction(game_id=game.id, player_id=player1.id, turn=0, hour=hour,
                                   transaction_type="market_revenue", amount=3500,
                                   description="Market revenue")
        trans_cost = Transaction(game_id=game.id, player_id=player1.id, turn=0, hour=hour,
                                transaction_type="variable_cost", amount=-3000,
                                description="Variable costs")
        test_db.add_all([trans_revenue, trans_cost])

    test_db.commit()

    return {
        "game": game,
        "players": [player1, player2],
        "generators": [gen1, gen2],
        "bus": bus,
    }


class TestAnalyticsService:
    """Test analytics calculations and data aggregation."""

    def test_market_clearing_results(self, test_db: Session, analytics_service: AnalyticsService, game_with_history):
        """Retrieve market clearing results for a specific hour."""
        game = game_with_history["game"]
        
        # Act: Get market clearing result
        result = analytics_service.get_market_clearing_results(game_id=game.id, turn=0, hour=6)
        
        # Assert: Result contains clearing price, demand, generation
        assert result is not None
        assert result["clearing_price"] == 35
        assert result["demand_forecast"] == 240
        assert result["demand_actual"] == 240
        assert result["total_accepted_generation"] == 240

    def test_merit_order_curve(self, test_db: Session, analytics_service: AnalyticsService, game_with_history):
        """Generate merit order curve data with bid stack and cumulative quantity."""
        game = game_with_history["game"]
        
        # Act: Get merit order curve
        curve = analytics_service.get_merit_order_curve(game_id=game.id, turn=0, hour=0)
        
        # Assert: Curve contains bids sorted by price with cumulative quantity
        assert curve is not None
        assert "bids" in curve
        assert len(curve["bids"]) > 0
        assert "cumulative_quantity" in curve["bids"][0]
        assert "price" in curve["bids"][0]
        assert "generator" in curve["bids"][0]
        assert "status" in curve["bids"][0]
        assert curve["mcp"] == 35
        assert curve["demand_actual"] == 240

    def test_price_history(self, test_db: Session, analytics_service: AnalyticsService, game_with_history):
        """Get price history time series across multiple turns."""
        game = game_with_history["game"]
        
        # Act: Get price history
        history = analytics_service.get_price_history(game_id=game.id, turns_back=2)
        
        # Assert: History contains turn/hour/price data
        assert history is not None
        assert isinstance(history, list)
        assert len(history) > 0
        
        # Check structure of first entry
        entry = history[0]
        assert "turn" in entry
        assert "hour" in entry
        assert "mcp" in entry
        assert "demand_forecast" in entry
        assert "demand_actual" in entry

    def test_player_performance(self, test_db: Session, analytics_service: AnalyticsService, game_with_history):
        """Calculate player performance metrics."""
        game = game_with_history["game"]
        players = game_with_history["players"]
        
        # Act: Get player performance
        perf = analytics_service.get_player_performance(game_id=game.id, player_id=players[0].id)
        
        # Assert: Performance includes cash, revenue, costs, profit
        assert perf is not None
        assert "cash_balance" in perf
        assert "cumulative_profit" in perf
        assert "total_revenue" in perf
        assert "total_costs" in perf
        assert "bids_submitted" in perf
        assert "bids_accepted" in perf
        assert "acceptance_rate" in perf
        assert "market_share_pct" in perf

    def test_leaderboard(self, test_db: Session, analytics_service: AnalyticsService, game_with_history):
        """Rank players by cash balance and profit."""
        game = game_with_history["game"]
        
        # Act: Get leaderboard
        leaderboard = analytics_service.get_leaderboard(game_id=game.id, sort_by="cash_balance")
        
        # Assert: Leaderboard contains ranked players
        assert leaderboard is not None
        assert isinstance(leaderboard, list)
        assert len(leaderboard) > 0
        
        # First entry should be dictionary with rank, player info, and metrics
        entry = leaderboard[0]
        assert "rank" in entry
        assert "player_name" in entry
        assert "cash_balance" in entry
        assert "metric" in entry

    def test_system_statistics(self, test_db: Session, analytics_service: AnalyticsService, game_with_history):
        """Calculate system-wide statistics."""
        game = game_with_history["game"]
        
        # Act: Get system stats
        stats = analytics_service.get_system_statistics(game_id=game.id)
        
        # Assert: Stats include energy, price, reliability metrics
        assert stats is not None
        assert "total_energy_traded_mwh" in stats
        assert "average_mcp" in stats
        assert "min_mcp" in stats
        assert "max_mcp" in stats
        assert "total_turns_cleared" in stats
        assert "demand_met_pct" in stats

    def test_price_history_filters_by_turns(self, test_db: Session, analytics_service: AnalyticsService, game_with_history):
        """Price history respects turns_back parameter."""
        game = game_with_history["game"]
        
        # Act: Get recent price history (only turn 1)
        history = analytics_service.get_price_history(game_id=game.id, turns_back=1)
        
        # Assert: Only turn 1 data (or current turn - 1)
        turns_in_history = set(entry["turn"] for entry in history)
        # Should only have turn 1 data (most recent)
        assert all(t >= game.current_turn - 1 for t in turns_in_history)
