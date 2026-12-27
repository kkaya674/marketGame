"""Portfolio management API endpoints."""

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.middleware.auth import get_current_user
from app.models import Game, Generator, Player, User
from app.schemas import GeneratorInfo

router = APIRouter(prefix="/api/v1/portfolio", tags=["Portfolio"])


@router.get("/generators", response_model=List[GeneratorInfo])
def get_generators(
    game_id: int = Query(...),
    player_id: Optional[int] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List generators for the current user's player (or another player for GM/admin/creator)."""
    game = db.query(Game).filter(Game.id == game_id).first()
    if not game:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Game {game_id} not found"
        )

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
    else:
        player = (
            db.query(Player)
            .filter(Player.id == player_id, Player.game_id == game_id)
            .first()
        )
        if not player:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Player not found"
            )
        is_owner = player.user_id == current_user.id
        can_query_any = game.created_by == current_user.id or current_user.role in (
            "admin",
            "gm",
        )
        if not is_owner and not can_query_any:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only view your own generators",
            )

    generators = (
        db.query(Generator)
        .filter(Generator.game_id == game_id, Generator.player_id == player.id)
        .order_by(Generator.id.asc())
        .all()
    )
    return [GeneratorInfo.model_validate(generator) for generator in generators]


# ---------------------------------------------------------------------------
# Deferred MVP stubs (Plan 003): return 200 placeholders, never crash.
# ---------------------------------------------------------------------------
@router.post("/build_plant")
def build_plant(
    current_user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """Build new power plant (deferred - Plan 003)."""
    return {"message": "Build plant endpoint - detailed implementation in Plan 003"}


@router.post("/retire_plant/{generator_id}")
def retire_plant(
    generator_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retire power plant (deferred - Plan 003)."""
    return {"message": "Retire plant endpoint - detailed implementation in Plan 003"}


@router.get("/maintenance_schedule")
def get_maintenance_schedule(
    current_user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """Get maintenance schedule (deferred - Plan 003)."""
    return {"message": "Maintenance schedule - detailed implementation in Plan 003"}
