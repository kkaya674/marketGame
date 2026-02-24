"""Financial reporting API endpoints (stubs)."""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.middleware.auth import get_current_user, require_role
from app.models import User

router = APIRouter(prefix="/api/v1/financial", tags=["Financial"])


@router.get("/balance_sheet")
def get_balance_sheet(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get player balance sheet (stub - full implementation in Plan 004)."""
    return {"message": "Balance sheet - detailed implementation in Plan 004"}


@router.get("/cash_flow")
def get_cash_flow(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get player cash flow statement (stub - full implementation in Plan 004)."""
    return {"message": "Cash flow statement - detailed implementation in Plan 004"}


@router.get("/p_and_l")
def get_profit_loss(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get player profit & loss statement (stub - full implementation in Plan 004)."""
    return {"message": "P&L statement - detailed implementation in Plan 004"}


@router.get("/contracts")
def get_contracts(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get player's active contracts (FTR, PPA, etc.) (stub - full implementation in Plan 004)."""
    return {"message": "Active contracts - detailed implementation in Plan 004"}
