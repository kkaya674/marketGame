"""AI service for AI-controlled players and bidding strategies."""

import json
import random
from typing import Optional, Dict
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.models import (
    Player, Generator, Bid, MarketResult, Load, User
)
from app.services.bid_service import BidService


class AIService:
    """Manages AI player creation and bidding strategies."""

    def __init__(self, db: Session):
        """Initialize AI service."""
        self.db = db
        self.bid_service = BidService(db=db)
        
        # Price multipliers for each strategy
        self.strategy_multipliers = {
            "conservative": 1.20,    # +20% markup
            "aggressive": 1.05,      # +5% markup
            "balanced": 1.10,        # +10% markup (adaptive to forecast)
            "greedy": 0.98           # -2% discount (below forecast)
        }
        
        # Capacity utilization for each strategy
        self.capacity_utilization = {
            "conservative": 1.0,     # Full capacity
            "aggressive": 0.8,       # 80% capacity
            "balanced": 0.9,         # 90% capacity
            "greedy": 0.75           # 75% capacity (risky)
        }

    def create_ai_player(self, game_id: int, role: str, strategy: str) -> Optional[Player]:
        """Create or get system AI player for a game."""
        # Get or create system AI user
        ai_user = self.db.query(User).filter_by(username="ai_system").first()
        
        if not ai_user:
            ai_user = User(
                username="ai_system",
                email="ai@system.local",
                hashed_password="ai_system_hash_do_not_use"
            )
            self.db.add(ai_user)
            self.db.flush()
        
        # Create AI player with strategy
        ai_player = Player(
            game_id=game_id,
            user_id=ai_user.id,
            company_name=f"AI-{strategy.title()}-Bot",
            role=role,
            cash_balance=1000000,  # Give AI same capital as humans
            strategy=strategy
        )
        self.db.add(ai_player)
        self.db.commit()
        
        return ai_player

    def ai_submit_bids(self, game_id: int, turn: int) -> int:
        """Submit bids for all AI-controlled generators in a turn."""
        # Find all AI players in game
        ai_players = self.db.query(Player).filter(
            Player.game_id == game_id,
            Player.strategy.isnot(None)  # AI players have strategy set
        ).all()
        
        bid_count = 0
        
        for ai_player in ai_players:
            # Get all generators owned by this AI player
            generators = self.db.query(Generator).filter(
                Generator.game_id == game_id,
                Generator.player_id == ai_player.id
            ).all()
            
            for generator in generators:
                # Generate bid for each hour of the day
                for hour in range(1, 25):  # Hours 1-24
                    bid_price = self._calculate_bid_price(
                        generator=generator,
                        strategy=ai_player.strategy,
                        game_id=game_id,
                        turn=turn
                    )
                    
                    bid_quantity = self._calculate_bid_quantity(
                        generator=generator,
                        strategy=ai_player.strategy
                    )
                    
                    # Create single-block bid for the hour
                    bid_block = {
                        "quantity_mw": bid_quantity,
                        "price_eur_per_mwh": bid_price
                    }
                    
                    # Submit bid through BidService
                    try:
                        self.bid_service.submit_bid(
                            player_id=ai_player.id,
                            generator_id=generator.id,
                            market_type="day_ahead",
                            blocks=[bid_block],
                            delivery_hour=hour
                        )
                        bid_count += 1
                    except Exception as e:
                        # Log but continue - one failed bid shouldn't stop others
                        print(f"AI bid submission error for {generator.name}: {e}")
                        continue
        
        return bid_count

    def _calculate_bid_price(
        self,
        generator: Generator,
        strategy: str,
        game_id: int,
        turn: int
    ) -> float:
        """Calculate bid price based on AI strategy."""
        base_price = generator.marginal_cost
        
        if strategy == "conservative":
            # Conservative: markup on marginal cost
            price = base_price * self.strategy_multipliers["conservative"]
        
        elif strategy == "aggressive":
            # Aggressive: minimal markup
            price = base_price * self.strategy_multipliers["aggressive"]
        
        elif strategy == "balanced":
            # Balanced: adapt to forecast price if available
            forecast_price = self._get_market_forecast_price(game_id, turn)
            if forecast_price:
                # Bid at forecast ± 5%
                price = forecast_price * (0.95 + random.random() * 0.10)
            else:
                # Fallback to moderate markup
                price = base_price * self.strategy_multipliers["balanced"]
        
        elif strategy == "greedy":
            # Greedy: bid just below market forecast to ensure acceptance
            forecast_price = self._get_market_forecast_price(game_id, turn)
            if forecast_price:
                price = forecast_price * 0.97  # 3% below forecast
            else:
                # Fallback: bid at marginal cost (break-even)
                price = base_price
        
        else:
            # Unknown strategy - use conservative
            price = base_price * 1.2
        
        # Add ±5% price noise to all strategies (realistic market behavior)
        price_noise = 1.0 + (random.random() - 0.5) * 0.10  # ±5%
        final_price = price * price_noise
        
        # Ensure price doesn't go below marginal cost
        return max(final_price, base_price * 0.95)

    def _calculate_bid_quantity(self, generator: Generator, strategy: str) -> float:
        """Calculate bid quantity (MW) based on AI strategy risk profile."""
        max_capacity = generator.capacity_mw
        utilization = self.capacity_utilization.get(strategy, 0.9)
        
        quantity = max_capacity * utilization
        
        # Apply small randomness (±5%) to quantities too
        noise = random.random() * 0.10 + 0.95  # Produces 0.95 to 1.05
        final_quantity = quantity * noise
        
        # Cap at max capacity to ensure bid validation passes
        return min(final_quantity, max_capacity * 0.99)

    def _get_demand_forecast(self, game_id: int, turn: int) -> Optional[float]:
        """Get total demand forecast for a turn (not perfect knowledge)."""
        # Query all Load records for the turn
        total_forecast = self.db.query(func.sum(Load.demand_forecast_mw)).filter(
            Load.game_id == game_id,
            Load.turn == turn
        ).scalar()
        
        return total_forecast if total_forecast else None

    def _get_market_forecast_price(self, game_id: int, turn: int) -> Optional[float]:
        """Get historical market clearing price trend for forecasting."""
        # Look back at last 2 turns' clearing prices
        recent_results = self.db.query(MarketResult.clearing_price).filter(
            MarketResult.game_id == game_id,
            MarketResult.turn >= max(0, turn - 2),
            MarketResult.market_type == "day_ahead"
        ).all()
        
        if not recent_results:
            return None
        
        prices = [r[0] for r in recent_results if r[0] is not None]
        
        if not prices:
            return None
        
        # Return average of recent clearing prices as forecast
        return sum(prices) / len(prices)

    def get_ai_players_in_game(self, game_id: int):
        """Get all AI players in a game."""
        return self.db.query(Player).filter(
            Player.game_id == game_id,
            Player.strategy.isnot(None)
        ).all()
