"""Network topology API endpoints (stubs)."""

from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.middleware.auth import get_current_user
from app.models import User

router = APIRouter(prefix="/api/v1/network", tags=["Network"])


@router.get("/topology")
def get_topology(
    game_id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get network topology (buses, lines, generators by location) (stub - full implementation in Plan 003)."""
    return {"message": "Network topology - detailed implementation in Plan 003"}


@router.get("/power_flow_results")
def get_power_flow_results(
    game_id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get power flow results (line loadings, voltages) (stub - full implementation in Plan 003)."""
    return {"message": "Power flow results - detailed implementation in Plan 003"}


@router.get("/congestion_status")
def get_congestion_status(
    game_id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get congestion status (stub - full implementation in Plan 003)."""
    return {"message": "Congestion status - detailed implementation in Plan 003"}
