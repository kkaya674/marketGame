"""Market operation API endpoints (stubs)."""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.middleware.auth import get_current_user, require_role
from app.models import User

router = APIRouter(prefix="/api/v1/market", tags=["Market"])


@router.post("/bids")
def submit_bid(
    current_user: User = Depends(require_role("genco", "trader")),
    db: Session = Depends(get_db)
):
    """Submit a bid to the market (stub - full implementation in Plan 002)."""
    return {"message": "Bid submission endpoint - detailed implementation in Plan 002"}


@router.get("/bids")
def get_user_bids(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get user's active bids (stub - full implementation in Plan 002)."""
    return {"message": "Get user bids - detailed implementation in Plan 002"}


@router.delete("/bids/{bid_id}")
def cancel_bid(
    bid_id: int,
    current_user: User = Depends(require_role("genco", "trader")),
    db: Session = Depends(get_db)
):
    """Cancel a bid (stub - full implementation in Plan 002)."""
    return {"message": "Bid cancellation endpoint - detailed implementation in Plan 002"}


@router.get("/clearing_results")
def get_clearing_results(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get market clearing results (stub - full implementation in Plan 002)."""
    return {"message": "Market clearing results - detailed implementation in Plan 002"}


@router.get("/merit_order")
def get_merit_order(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get bid merit order for visualization (stub - full implementation in Plan 002)."""
    return {"message": "Merit order - detailed implementation in Plan 002"}
