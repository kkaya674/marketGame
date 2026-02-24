"""Tests for AI service - AI player bidding strategies."""

import pytest
from sqlalchemy.orm import Session
from app.models import (
    Game, Player, Generator, Bus, Load, Bid, MarketResult, User
)
from app.services.ai_service import AIService


@pytest.fixture
def ai_service(test_db: Session) -> AIService:
    """Create AIService instance with test database."""
    return AIService(db=test_db)


@pytest.fixture
def game_with_ai_players(test_db: Session):
    """Create a game with AI players and generators."""
    # Create game
    game = Game(name="AI Test Game", max_turns=5, status="in_progress", created_by=1)
    test_db.add(game)
    test_db.flush()

    # Create AI players with different strategies (each needs own user)
    strategies = ["conservative", "aggressive", "balanced", "greedy"]
    ai_players = []
    
    for i, strategy in enumerate(strategies):
        # Create unique user for each AI player
        ai_user = User(
            username=f"ai_{strategy}_{i}",
            email=f"ai_{strategy}@system.local",
            hashed_password="hash"
        )
        test_db.add(ai_user)
        test_db.flush()
        
        player = Player(
            game_id=game.id,
            user_id=ai_user.id,
            company_name=f"AI-{strategy.title()}",
            role="genco",
            cash_balance=1000000,
            strategy=strategy
        )
        test_db.add(player)
        test_db.flush()
        ai_players.append(player)

    # Create bus and loads
    bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
    test_db.add(bus)
    test_db.flush()

    for hour in range(24):
        load = Load(game_id=game.id, bus_id=bus.id, hour=hour, turn=0,
                   demand_mw=200, demand_forecast_mw=200)
        test_db.add(load)
    test_db.flush()

    # Create generators for each AI player
    generators = []
    for i, player in enumerate(ai_players):
        gen = Generator(
            game_id=game.id,
            bus_id=bus.id,
            player_id=player.id,
            name=f"AI-Gen-{i}",
            gen_type="Gas",
            capacity_mw=100,
            marginal_cost=40,
            startup_cost=200
        )
        test_db.add(gen)
        test_db.flush()
        generators.append(gen)

    # Create some market history (for balanced/adaptive strategies)
    for turn in range(2):
        for hour in [0, 12]:
            result = MarketResult(
                game_id=game.id,
                turn=turn,
                hour=hour,
                market_type="day_ahead",
                clearing_price=45 + turn * 5,  # Price varies by turn
                demand_forecast=200,
                demand_actual=210,
                total_accepted_generation=200
            )
            test_db.add(result)
    test_db.commit()

    return {
        "game": game,
        "ai_players": ai_players,
        "generators": generators,
        "bus": bus,
    }


class TestAIBiddingStrategies:
    """Test AI player bidding strategies."""

    def test_conservative_strategy_bid_price(self, test_db: Session, ai_service: AIService, game_with_ai_players):
        """Conservative strategy: bid at marginal_cost + 20%."""
        players = game_with_ai_players["ai_players"]
        generators = game_with_ai_players["generators"]
        
        conservative_player = players[0]  # First is conservative
        conservative_gen = generators[0]
        
        # Act: Generate bid for conservative strategy
        bid_price = ai_service._calculate_bid_price(
            generator=conservative_gen,
            strategy="conservative",
            game_id=game_with_ai_players["game"].id,
            turn=0
        )
        
        # Assert: Price ≈ marginal_cost * 1.2
        expected_price = conservative_gen.marginal_cost * 1.2
        assert abs(bid_price - expected_price) < expected_price * 0.1  # Within 10% (±5% noise tolerance)

    def test_aggressive_strategy_bid_price(self, test_db: Session, ai_service: AIService, game_with_ai_players):
        """Aggressive strategy: bid at marginal_cost + 5%."""
        generators = game_with_ai_players["generators"]
        aggressive_gen = generators[1]  # Second is aggressive
        
        # Act: Generate bid for aggressive strategy
        bid_price = ai_service._calculate_bid_price(
            generator=aggressive_gen,
            strategy="aggressive",
            game_id=game_with_ai_players["game"].id,
            turn=0
        )
        
        # Assert: Price ≈ marginal_cost * 1.05
        expected_price = aggressive_gen.marginal_cost * 1.05
        assert abs(bid_price - expected_price) < expected_price * 0.15  # Within 15% (±5% noise + 1.05 base)

    def test_greedy_strategy_bid_quantity(self, test_db: Session, ai_service: AIService, game_with_ai_players):
        """Test different quantity strategies."""
        generators = game_with_ai_players["generators"]
        
        # Conservative = full capacity (100%)
        conservative_qty = ai_service._calculate_bid_quantity(generators[0], strategy="conservative")
        assert 95 < conservative_qty <= 100  # Allow ±5% randomness
        
        # Aggressive = 80% capacity
        aggressive_qty = ai_service._calculate_bid_quantity(generators[1], strategy="aggressive")
        assert 75 < aggressive_qty <= 85  # Allow ±5% randomness

    def test_ai_submit_bids_for_turn(self, test_db: Session, ai_service: AIService, game_with_ai_players):
        """AI players submit bids for all their generators during turn."""
        game = game_with_ai_players["game"]
        ai_players = game_with_ai_players["ai_players"]
        
        # Act: AI submit bids for turn 0
        bid_count = ai_service.ai_submit_bids(game_id=game.id, turn=0)
        
        # Assert: Bids created for all AI generators (4 players × 24 hours = 96 bids)
        assert bid_count == 96  # 4 AI players × 24 hours each
        
        bids = test_db.query(Bid).filter(Bid.game_id == game.id).all()
        assert len(bids) == 96
        
        # Check bid properties
        for bid in bids:
            assert bid.status == "active"
            assert bid.market_type == "day_ahead"
            
            # Check bid blocks exist
            import json
            blocks = json.loads(bid.bid_blocks)
            assert len(blocks) == 1  # Single-block bids
            block = blocks[0]
            assert block["price_eur_per_mwh"] > 0
            assert 0 < block["quantity_mw"] <= 100

    def test_bid_prices_vary_by_strategy(self, test_db: Session, ai_service: AIService, game_with_ai_players):
        """Different strategies produce different bid prices."""
        game = game_with_ai_players["game"]
        generators = game_with_ai_players["generators"]
        
        # Calculate prices for different strategies using same generator
        test_gen = generators[0]
        
        conservative_price = ai_service._calculate_bid_price(test_gen, "conservative", game.id, 0)
        aggressive_price = ai_service._calculate_bid_price(test_gen, "aggressive", game.id, 0)
        
        # Aggressive should bid lower (closer to marginal cost)
        assert aggressive_price < conservative_price

    def test_ai_bids_economically_rational(self, test_db: Session, ai_service: AIService, game_with_ai_players):
        """AI bids should be within economic bounds."""
        generators = game_with_ai_players["generators"]
        game = game_with_ai_players["game"]
        
        for gen in generators:
            for strategy in ["conservative", "aggressive", "balanced", "greedy"]:
                bid_price = ai_service._calculate_bid_price(gen, strategy, game.id, 0)
                
                # Bid price should be >= marginal cost (at least break-even)
                assert bid_price >= gen.marginal_cost * 0.95  # Allow 5% margin for noise
                
                # Bid price should not be absurdly high (say, < 10x marginal cost)
                assert bid_price < gen.marginal_cost * 10

    def test_ai_player_creation(self, test_db: Session, ai_service: AIService):
        """Create AI player for a game."""
        # Setup: Create game and system user
        game = Game(name="Test Game", max_turns=5, status="in_progress", created_by=1)
        test_db.add(game)
        test_db.flush()
        
        ai_user = User(username="ai_system", email="ai@system.local", hashed_password="hash")
        test_db.add(ai_user)
        test_db.flush()
        
        bus = Bus(game_id=game.id, name="Bus 1", zone="Zone A", voltage_kv=110)
        test_db.add(bus)
        test_db.commit()
        
        # Act: Create AI player
        ai_player = ai_service.create_ai_player(
            game_id=game.id,
            role="genco",
            strategy="aggressive"
        )
        
        # Assert: Player created with correct attributes
        assert ai_player is not None
        assert ai_player.strategy == "aggressive"
        assert ai_player.role == "genco"
        assert ai_player.cash_balance == 1000000

    def test_no_cheating_on_demand_forecast(self, test_db: Session, ai_service: AIService, game_with_ai_players):
        """AI uses aggregate demand forecast (real data), not perfect hour-by-hour demand."""
        game = game_with_ai_players["game"]
        
        # Get forecast that AI would use
        forecast = ai_service._get_demand_forecast(game_id=game.id, turn=0)
        
        # Assert: Forecast is reasonable (total across 24 hours)
        assert forecast is not None
        assert forecast > 0
        # Should be 24 hours × 200 MW = 4800 MW
        assert 4500 < forecast < 5100
