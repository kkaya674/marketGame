"""Analytics API endpoints (stubs)."""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.middleware.auth import get_current_user
from app.models import User

router = APIRouter(prefix="/api/v1/analytics", tags=["Analytics"])


@router.get("/game_statistics")
def get_game_statistics(
    game_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get game-wide statistics (stub - full implementation in Plan 005)."""
    return {"message": "Game statistics - detailed implementation in Plan 005"}


@router.get("/player_performance")
def get_player_performance(
    game_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get player performance metrics (stub - full implementation in Plan 005)."""
    return {"message": "Player performance - detailed implementation in Plan 005"}


@router.get("/price_history")
def get_price_history(
    game_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get historical price data (stub - full implementation in Plan 005)."""
    return {"message": "Price history - detailed implementation in Plan 005"}


@router.get("/leaderboard")
def get_leaderboard(
    game_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get game leaderboard (stub - full implementation in Plan 005)."""
    return {"message": "Leaderboard - detailed implementation in Plan 005"}
