"""AI service for AI-controlled players and bidding strategies."""

import logging
import secrets
from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config.settings import settings
from app.models import Game, Generator, Load, MarketResult, Player, User
from app.services.bid_service import BidService
from app.services.game_service import GameService
from app.utils.security import hash_password

logger = logging.getLogger(__name__)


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

    def _create_ai_user(self) -> User:
        """Create a dedicated, non-login AI user for one AI player.

        Using a unique AI user per AI player avoids the uq_game_user unique
        constraint limiting games to a single AI participant.
        """
        base_username = "ai_system"
        suffix = 0
        while True:
            username = f"{base_username}_{suffix}"
            if self.db.query(User.id).filter(User.username == username).first() is None:
                break
            suffix += 1
        email = f"{username}@system.local"
        ai_user = User(
            username=username,
            email=email,
            hashed_password=hash_password(secrets.token_urlsafe(24)),
            role="observer",
        )
        self.db.add(ai_user)
        self.db.flush()
        return ai_user

    def create_ai_player(
        self,
        game_id: int,
        role: str = "genco",
        strategy: str = "balanced",
        company_name: Optional[str] = None,
        commit: bool = True,
    ) -> Optional[Player]:
        """Create a system AI player for a game and assign the AI starter set."""
        game = self.db.query(Game).filter(Game.id == game_id).first()
        if game is None:
            raise ValueError(f"Game {game_id} not found")

        ai_user = self._create_ai_user()
        ai_player = Player(
            game_id=game_id,
            user_id=ai_user.id,
            company_name=company_name or f"AI {strategy.title()}",
            role=role,
            cash_balance=settings.default_starting_cash,
            cumulative_profit=0.0,
            strategy=strategy,
        )
        self.db.add(ai_player)
        self.db.flush()

        # Assign AI starter portfolio (set 2). This also ensures the game has a
        # playable world if it was created outside the normal API flow.
        game_service = GameService(self.db)
        game_service.assign_starter_portfolio(ai_player, 2)

        if commit:
            self.db.commit()
            self.db.refresh(ai_player)
        else:
            self.db.flush()
        return ai_player

    def ai_submit_bids(self, game_id: int, turn: int, commit: bool = True) -> int:
        """Submit day-ahead bids for all 24 hours of a turn for AI generators."""
        ai_players = self.db.query(Player).filter(
            Player.game_id == game_id,
            Player.strategy.isnot(None),
        ).all()

        bid_count = 0
        for ai_player in ai_players:
            generators = (
                self.db.query(Generator)
                .filter(
                    Generator.game_id == game_id,
                    Generator.player_id == ai_player.id,
                )
                .all()
            )
            for generator in generators:
                if generator.status != "online":
                    continue
                for hour in range(1, 25):  # Delivery hours 1..24
                    bid_price = self._calculate_bid_price(
                        generator=generator,
                        strategy=ai_player.strategy or "balanced",
                        game_id=game_id,
                        turn=turn,
                    )
                    bid_quantity = self._calculate_bid_quantity(
                        generator=generator,
                        strategy=ai_player.strategy or "balanced",
                    )
                    bid_block = {
                        "quantity_mw": bid_quantity,
                        "price_eur_per_mwh": bid_price,
                    }
                    try:
                        self.bid_service.submit_bid(
                            player_id=ai_player.id,
                            generator_id=generator.id,
                            market_type="day_ahead",
                            blocks=[bid_block],
                            delivery_hour=hour,
                            commit=False,
                        )
                        bid_count += 1
                    except Exception as exc:  # noqa: BLE001 - one bad bid must not stop the turn
                        logger.warning(
                            "AI bid submission failed for generator %s hour %s: %s",
                            generator.name,
                            hour,
                            exc,
                        )
                        continue

        if commit:
            self.db.commit()
        else:
            self.db.flush()
        return bid_count

    def _calculate_bid_price(
        self,
        generator: Generator,
        strategy: str,
        game_id: int,
        turn: int,
    ) -> float:
        """Calculate bid price based on AI strategy (clamped to contract bounds)."""
        base_price = float(generator.marginal_cost or 0.0)

        if strategy == "conservative":
            price = base_price * self.strategy_multipliers["conservative"]
        elif strategy == "aggressive":
            price = base_price * self.strategy_multipliers["aggressive"]
        elif strategy == "balanced":
            forecast_price = self._get_market_forecast_price(game_id, turn)
            if forecast_price:
                price = forecast_price * (0.95 + 0.10 * 0.5)
            else:
                price = base_price * self.strategy_multipliers["balanced"]
        elif strategy == "greedy":
            forecast_price = self._get_market_forecast_price(game_id, turn)
            if forecast_price:
                price = forecast_price * 0.97
            else:
                price = base_price
        else:
            price = base_price * 1.2

        price_noise = 1.0 + (0.10 * 0.5)  # deterministic midpoint noise; tests allow ±5%
        final_price = price * price_noise
        final_price = max(0.0, min(500.0, final_price))
        # Never bid below 95% of marginal cost (unless that exceeds the cap).
        return max(final_price, min(base_price * 0.95, 500.0))

    def _calculate_bid_quantity(self, generator: Generator, strategy: str) -> float:
        """Calculate bid quantity (MW) based on AI strategy risk profile."""
        max_capacity = float(generator.capacity_mw)
        utilization = self.capacity_utilization.get(strategy, 0.9)
        quantity = max_capacity * utilization
        # Cap at 99% capacity so validation always passes with margin.
        final_quantity = min(quantity, max_capacity * 0.99)
        return max(1.0, final_quantity)

    def _get_demand_forecast(self, game_id: int, turn: int) -> Optional[float]:
        """Get total demand forecast for a turn (not perfect knowledge)."""
        total_forecast = self.db.query(func.sum(Load.demand_forecast_mw)).filter(
            Load.game_id == game_id,
            Load.turn == turn,
        ).scalar()
        return float(total_forecast) if total_forecast else None

    def _get_market_forecast_price(self, game_id: int, turn: int) -> Optional[float]:
        """Get historical market clearing price trend for forecasting."""
        recent_results = (
            self.db.query(MarketResult.clearing_price)
            .filter(
                MarketResult.game_id == game_id,
                MarketResult.turn >= max(1, turn - 2),
                MarketResult.turn < turn,
                MarketResult.market_type == "day_ahead",
            )
            .all()
        )
        prices = [r[0] for r in recent_results if r[0] is not None]
        if not prices:
            return None
        return sum(prices) / len(prices)

    def get_ai_players_in_game(self, game_id: int):
        """Get all AI players in a game."""
        return self.db.query(Player).filter(
            Player.game_id == game_id,
            Player.strategy.isnot(None),
        ).all()
