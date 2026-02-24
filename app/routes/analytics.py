"""Analytics API endpoints - market data and visualization."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.middleware.auth import get_current_user
from app.models import User
from app.services.analytics_service import AnalyticsService

router = APIRouter(prefix="/api/v1/analytics", tags=["Analytics"])


@router.get("/system_stats")
def get_system_stats(
    game_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """Get system-wide statistics for a game."""
    analytics = AnalyticsService(db=db)
    stats = analytics.get_system_statistics(game_id=game_id)
    return stats


@router.get("/player_performance")
def get_player_performance(
    game_id: int, player_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """Get player performance metrics."""
    analytics = AnalyticsService(db=db)
    perf = analytics.get_player_performance(game_id=game_id, player_id=player_id)
    
    if not perf:
        raise HTTPException(status_code=404, detail="Player not found")
    
    return perf


@router.get("/price_history")
def get_price_history(
    game_id: int, turns_back: int = 10, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """Get historical price data across turns."""
    analytics = AnalyticsService(db=db)
    history = analytics.get_price_history(game_id=game_id, turns_back=turns_back)
    return {"data": history, "turns_requested": turns_back}


@router.get("/leaderboard")
def get_leaderboard(
    game_id: int, sort_by: str = "cash_balance", current_user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """Get game leaderboard ranked by metric."""
    valid_sorts = ["cash_balance", "cumulative_profit", "market_share"]
    if sort_by not in valid_sorts:
        sort_by = "cash_balance"
    
    analytics = AnalyticsService(db=db)
    leaderboard = analytics.get_leaderboard(game_id=game_id, sort_by=sort_by)
    return {"data": leaderboard, "sort_by": sort_by}
