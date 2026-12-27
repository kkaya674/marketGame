"""Analytics API endpoints - market data and visualization."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.middleware.auth import get_current_user
from app.models import Player, User
from app.schemas import (
    LeaderboardResponse,
    PlayerPerformance,
    PriceHistoryResponse,
    SystemStatsResponse,
)
from app.services.analytics_service import AnalyticsService

router = APIRouter(prefix="/api/v1/analytics", tags=["Analytics"])


@router.get("/system_stats", response_model=SystemStatsResponse)
def get_system_stats(
    game_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get system-wide statistics for a game."""
    return AnalyticsService(db=db).get_system_statistics(game_id=game_id)


@router.get("/player_performance", response_model=PlayerPerformance)
def get_player_performance(
    game_id: int,
    player_id: Optional[int] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get player performance metrics (defaults to the current user's player)."""
    if player_id is None:
        player = (
            db.query(Player)
            .filter(Player.game_id == game_id, Player.user_id == current_user.id)
            .first()
        )
        if not player:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Player not found for this game",
            )
        player_id = player.id

    perf = AnalyticsService(db=db).get_player_performance(
        game_id=game_id, player_id=player_id
    )
    if not perf:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Player not found"
        )
    return perf


@router.get("/price_history", response_model=PriceHistoryResponse)
def get_price_history(
    game_id: int,
    turns_back: int = Query(default=10, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get historical price data across the most recent processed turns."""
    history = AnalyticsService(db=db).get_price_history(
        game_id=game_id, turns_back=turns_back
    )
    return {"data": history, "turns_requested": turns_back}


@router.get("/leaderboard", response_model=LeaderboardResponse)
def get_leaderboard(
    game_id: int,
    sort_by: str = Query(default="cash_balance"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get game leaderboard ranked by cash_balance, cumulative_profit or market_share."""
    valid_sorts = ["cash_balance", "cumulative_profit", "market_share"]
    if sort_by not in valid_sorts:
        sort_by = "cash_balance"
    leaderboard = AnalyticsService(db=db).get_leaderboard(
        game_id=game_id, sort_by=sort_by
    )
    return {"data": leaderboard, "sort_by": sort_by}
