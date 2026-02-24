"""Market operation API endpoints."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.middleware.auth import get_current_user, require_role
from app.models import User, Player, Bid
from app.schemas import BidSubmitSchema, BidResponse
from app.services.bid_service import BidService
from app.services.analytics_service import AnalyticsService

router = APIRouter(prefix="/api/v1/market", tags=["Market"])


@router.post("/bids/submit", response_model=BidResponse)
def submit_bid(
    bid_data: BidSubmitSchema,
    current_user: User = Depends(require_role("genco", "trader")),
    db: Session = Depends(get_db),
):
    """Submit a bid to the market."""
    # Get player for this user in the specified game
    player = db.query(Player).filter(
        Player.user_id == current_user.id, Player.game_id == bid_data.game_id
    ).first()

    if not player:
        raise HTTPException(status_code=404, detail="Player not found for this game")

    bid_service = BidService(db=db)
    try:
        bid = bid_service.submit_bid(
            player_id=player.id,
            generator_id=bid_data.generator_id,
            market_type=bid_data.market_type,
            blocks=bid_data.blocks,
            delivery_hour=bid_data.delivery_hour,
        )
        return BidResponse.from_orm(bid)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/bids", response_model=list[BidResponse])
def get_user_bids(
    game_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get user's active bids for a game."""
    player = db.query(Player).filter(
        Player.user_id == current_user.id, Player.game_id == game_id
    ).first()

    if not player:
        raise HTTPException(status_code=404, detail="Player not found for this game")

    bids = db.query(Bid).filter(
        Bid.player_id == player.id, Bid.game_id == game_id, Bid.status == "active"
    ).all()

    return [BidResponse.from_orm(bid) for bid in bids]


@router.delete("/bids/{bid_id}", response_model=BidResponse)
def cancel_bid(
    bid_id: int,
    current_user: User = Depends(require_role("genco", "trader")),
    db: Session = Depends(get_db),
):
    """Cancel a bid."""
    bid = db.query(Bid).filter(Bid.id == bid_id).first()

    if not bid:
        raise HTTPException(status_code=404, detail="Bid not found")

    # Verify player owns the bid
    player = db.query(Player).filter(
        Player.user_id == current_user.id, Player.id == bid.player_id
    ).first()

    if not player:
        raise HTTPException(status_code=403, detail="You do not own this bid")

    bid_service = BidService(db=db)
    try:
        cancelled_bid = bid_service.cancel_bid(player_id=player.id, bid_id=bid_id)
        return BidResponse.from_orm(cancelled_bid)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.patch("/bids/{bid_id}", response_model=BidResponse)
def modify_bid(
    bid_id: int,
    bid_data: BidSubmitSchema,
    current_user: User = Depends(require_role("genco", "trader")),
    db: Session = Depends(get_db),
):
    """Modify an existing bid."""
    bid = db.query(Bid).filter(Bid.id == bid_id).first()

    if not bid:
        raise HTTPException(status_code=404, detail="Bid not found")

    # Verify player owns the bid
    player = db.query(Player).filter(
        Player.user_id == current_user.id, Player.id == bid.player_id
    ).first()

    if not player:
        raise HTTPException(status_code=403, detail="You do not own this bid")

    bid_service = BidService(db=db)
    try:
        modified_bid = bid_service.modify_bid(
            player_id=player.id, bid_id=bid_id, new_blocks=bid_data.blocks
        )
        return BidResponse.from_orm(modified_bid)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/clearing_results")
def get_clearing_results(
    game_id: int,
    turn: int,
    hour: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get market clearing results for a specific hour."""
    analytics = AnalyticsService(db=db)
    result = analytics.get_market_clearing_results(game_id=game_id, turn=turn, hour=hour)
    
    if not result:
        raise HTTPException(status_code=404, detail="Market clearing result not found")
    
    return result


@router.get("/merit_order")
def get_merit_order(
    game_id: int,
    turn: int,
    hour: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get bid merit order curve for visualization."""
    analytics = AnalyticsService(db=db)
    curve = analytics.get_merit_order_curve(game_id=game_id, turn=turn, hour=hour)
    
    if not curve:
        raise HTTPException(status_code=404, detail="Merit order data not found")
    
    return curve
