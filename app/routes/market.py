"""Market operation API endpoints."""

from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.middleware.auth import get_current_user, require_role
from app.models import Bid, Player, User
from app.schemas import (
    BidInfo,
    BidSubmitSchema,
    BulkBidResultSchema,
    BulkBidSubmitSchema,
    ClearingResultSchema,
    MarketResultsResponse,
    MeritOrderResponse,
)
from app.services.analytics_service import AnalyticsService
from app.services.bid_service import BidService, bid_to_info

router = APIRouter(prefix="/api/v1/market", tags=["Market"])


def _get_player(db: Session, user_id: int, game_id: int) -> Player:
    player = (
        db.query(Player)
        .filter(Player.user_id == user_id, Player.game_id == game_id)
        .first()
    )
    if not player:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Player not found for this game"
        )
    return player


def _get_owned_bid(db: Session, bid_id: int, user_id: int) -> Bid:
    bid = db.query(Bid).filter(Bid.id == bid_id).first()
    if not bid:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bid not found")
    owner = (
        db.query(Player.id)
        .filter(Player.id == bid.player_id, Player.user_id == user_id)
        .first()
    )
    if not owner:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="You do not own this bid"
        )
    return bid


@router.post("/bids/submit", response_model=BidInfo)
def submit_bid(
    bid_data: BidSubmitSchema,
    current_user: User = Depends(require_role("genco", "trader")),
    db: Session = Depends(get_db),
):
    """Submit a day-ahead bid for one generator and one delivery hour (1..24)."""
    player = _get_player(db, current_user.id, bid_data.game_id)
    bid_service = BidService(db=db)
    try:
        bid = bid_service.submit_bid(
            player_id=player.id,
            generator_id=bid_data.generator_id,
            market_type=bid_data.market_type,
            blocks=bid_data.blocks,
            delivery_hour=bid_data.delivery_hour,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return bid_to_info(bid)


@router.post("/bids/bulk", response_model=BulkBidResultSchema)
def bulk_submit_bids(
    bulk_data: BulkBidSubmitSchema,
    current_user: User = Depends(require_role("genco", "trader")),
    db: Session = Depends(get_db),
):
    """Atomically save up to 24 hourly day-ahead bids and cancel explicitly listed hours."""
    player = _get_player(db, current_user.id, bulk_data.game_id)
    bid_service = BidService(db=db)
    try:
        result = bid_service.bulk_submit(
            player_id=player.id,
            generator_id=bulk_data.generator_id,
            market_type=bulk_data.market_type,
            rows=bulk_data.rows,
            cancel_hours=bulk_data.cancel_hours,
        )
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    saved = sorted(result["saved"], key=lambda bid: (bid.delivery_end, bid.id))
    cancelled = sorted(result["cancelled"], key=lambda bid: (bid.delivery_end, bid.id))
    return BulkBidResultSchema(
        saved=[bid_to_info(bid) for bid in saved],
        cancelled=[bid_to_info(bid) for bid in cancelled],
        saved_count=len(saved),
        cancelled_count=len(cancelled),
    )


@router.get("/bids", response_model=List[BidInfo])
def get_user_bids(
    game_id: int,
    bid_status: str = Query(default="active", alias="status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get the current user's player bids (default: active only)."""
    if bid_status not in ("active", "all"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="status must be 'active' or 'all'",
        )
    player = _get_player(db, current_user.id, game_id)
    query = db.query(Bid).filter(Bid.player_id == player.id, Bid.game_id == game_id)
    if bid_status == "active":
        query = query.filter(Bid.status == "active")
    bids = query.order_by(Bid.delivery_end.asc(), Bid.id.asc()).all()
    return [bid_to_info(bid) for bid in bids]


@router.delete("/bids/{bid_id}", response_model=BidInfo)
def cancel_bid(
    bid_id: int,
    current_user: User = Depends(require_role("genco", "trader")),
    db: Session = Depends(get_db),
):
    """Cancel an active bid owned by the current user."""
    bid = _get_owned_bid(db, bid_id, current_user.id)
    bid_service = BidService(db=db)
    try:
        cancelled = bid_service.cancel_bid(player_id=bid.player_id, bid_id=bid_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return bid_to_info(cancelled)


@router.patch("/bids/{bid_id}", response_model=BidInfo)
def modify_bid(
    bid_id: int,
    bid_data: BidSubmitSchema,
    current_user: User = Depends(require_role("genco", "trader")),
    db: Session = Depends(get_db),
):
    """Replace an active bid with a new one (old bid becomes cancelled)."""
    bid = _get_owned_bid(db, bid_id, current_user.id)
    if bid_data.game_id != bid.game_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot move a bid to a different game",
        )

    bid_service = BidService(db=db)
    try:
        if (
            bid_data.generator_id == bid.generator_id
            and bid_data.delivery_hour == bid.delivery_end
            and bid_data.market_type == bid.market_type
        ):
            new_bid = bid_service.modify_bid(
                player_id=bid.player_id, bid_id=bid.id, new_blocks=bid_data.blocks
            )
        else:
            # Different generator/ hour: cancel old and submit new atomically.
            bid_service.cancel_bid(player_id=bid.player_id, bid_id=bid.id, commit=False)
            new_bid = bid_service.submit_bid(
                player_id=bid.player_id,
                generator_id=bid_data.generator_id,
                market_type=bid_data.market_type,
                blocks=bid_data.blocks,
                delivery_hour=bid_data.delivery_hour,
                commit=False,
            )
            db.commit()
            db.refresh(new_bid)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return bid_to_info(new_bid)


@router.get("/clearing_results", response_model=ClearingResultSchema)
def get_clearing_results(
    game_id: int,
    turn: int,
    hour: int = Query(..., ge=1, le=24),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get market clearing results for a specific turn and hour (1..24)."""
    analytics = AnalyticsService(db=db)
    result = analytics.get_market_clearing_results(game_id=game_id, turn=turn, hour=hour)
    if not result:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Market clearing result not found",
        )
    return result


@router.get("/results", response_model=MarketResultsResponse)
def get_market_results(
    game_id: int,
    turn: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get all hourly clearing results for a turn (empty array when none)."""
    analytics = AnalyticsService(db=db)
    return {
        "game_id": game_id,
        "turn": turn,
        "hours": analytics.get_turn_results(game_id=game_id, turn=turn),
    }


@router.get("/merit_order", response_model=MeritOrderResponse)
def get_merit_order(
    game_id: int,
    turn: int,
    hour: int = Query(..., ge=1, le=24),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get the merit-order bid stack for a turn and delivery hour (1..24)."""
    analytics = AnalyticsService(db=db)
    curve = analytics.get_merit_order_curve(game_id=game_id, turn=turn, hour=hour)
    if not curve:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Merit order data not found"
        )
    return curve
