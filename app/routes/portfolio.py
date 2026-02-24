"""Portfolio management API endpoints (stubs)."""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.middleware.auth import get_current_user, require_role
from app.models import User

router = APIRouter(prefix="/api/v1/portfolio", tags=["Portfolio"])


@router.get("/generators")
def get_generators(
    current_user: User = Depends(require_role("genco")),
    db: Session = Depends(get_db)
):
    """Get user's generators (stub - full implementation in Plan 003)."""
    return {"message": "User generators - detailed implementation in Plan 003"}


@router.post("/build_plant")
def build_plant(
    current_user: User = Depends(require_role("genco")),
    db: Session = Depends(get_db)
):
    """Build new power plant (stub - full implementation in Plan 003)."""
    return {"message": "Build plant endpoint - detailed implementation in Plan 003"}


@router.post("/retire_plant/{generator_id}")
def retire_plant(
    generator_id: int,
    current_user: User = Depends(require_role("genco")),
    db: Session = Depends(get_db)
):
    """Retire power plant (stub - full implementation in Plan 003)."""
    return {"message": "Retire plant endpoint - detailed implementation in Plan 003"}


@router.get("/maintenance_schedule")
def get_maintenance_schedule(
    current_user: User = Depends(require_role("genco")),
    db: Session = Depends(get_db)
):
    """Get maintenance schedule (stub - full implementation in Plan 003)."""
    return {"message": "Maintenance schedule - detailed implementation in Plan 003"}
