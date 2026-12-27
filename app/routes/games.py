"""Game management API endpoints."""

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.middleware.auth import get_current_user
from app.models import Event, Game, Generator, Player, User
from app.schemas import (
    PLAYER_ROLES,
    AdvanceTurnResponse,
    EventInfo,
    GameCreate,
    GameDetail,
    GeneratorInfo,
    MyPlayerResponse,
    PlayerInfo,
    PlayerJoin,
    StartGameResponse,
)
from app.services.ai_service import AIService
from app.services.game_service import GameService
from app.services.turn_service import TurnService

router = APIRouter(prefix="/api/v1/games", tags=["Games"])


def _get_game_or_404(db: Session, game_id: int) -> Game:
    game = db.query(Game).filter(Game.id == game_id).first()
    if not game:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Game {game_id} not found"
        )
    return game


def _can_manage_game(game: Game, user: User) -> bool:
    """Game creator or global admin/gm may start/advance the game."""
    return game.created_by == user.id or user.role in ("admin", "gm")


def _game_detail(game: Game) -> GameDetail:
    return GameDetail.model_validate(game)


def _player_info(player: Player) -> PlayerInfo:
    return PlayerInfo.model_validate(player)


def _generator_info(generator: Generator) -> GeneratorInfo:
    return GeneratorInfo.model_validate(generator)


# ---------------------------------------------------------------------------
# List / create
# ---------------------------------------------------------------------------
@router.get("", response_model=List[GameDetail])
def list_games(
    current_user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """List all games newest first, with players included."""
    games = (
        db.query(Game).order_by(Game.created_at.desc(), Game.id.desc()).all()
    )
    return [_game_detail(game) for game in games]


@router.post("/create", response_model=GameDetail, status_code=status.HTTP_201_CREATED)
def create_game(
    game_create: GameCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a game (any authenticated user; creator becomes the game master).

    Provisions the default 4-bus/3-line network and 24h demand for every turn.
    """
    game = GameService(db).create_game(current_user.id, game_create)
    return _game_detail(game)


# ---------------------------------------------------------------------------
# Detail / players / join
# ---------------------------------------------------------------------------
@router.get("/{game_id}", response_model=GameDetail)
def get_game(
    game_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get game details and state."""
    game = _get_game_or_404(db, game_id)
    return _game_detail(game)


@router.get("/{game_id}/players", response_model=List[PlayerInfo])
def get_game_players(
    game_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List players in a game."""
    _get_game_or_404(db, game_id)
    players = (
        db.query(Player).filter(Player.game_id == game_id).order_by(Player.id.asc()).all()
    )
    return [_player_info(player) for player in players]


@router.post(
    "/{game_id}/join", response_model=PlayerInfo, status_code=status.HTTP_201_CREATED
)
def join_game(
    game_id: int,
    player_data: PlayerJoin,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Join a setup-state game and receive a starter generator portfolio."""
    game = _get_game_or_404(db, game_id)

    if game.status != "setup":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Game is not in setup status; joining is closed",
        )
    if player_data.role not in PLAYER_ROLES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Invalid player role '{player_data.role}'. "
                f"Allowed roles: {', '.join(PLAYER_ROLES)}"
            ),
        )

    existing_player = (
        db.query(Player)
        .filter(Player.game_id == game_id, Player.user_id == current_user.id)
        .first()
    )
    if existing_player:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User is already a player in this game",
        )

    try:
        player = GameService(db).add_human_player(
            game=game,
            user_id=current_user.id,
            company_name=player_data.company_name,
            role=player_data.role,
        )
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User is already a player in this game",
        )
    return _player_info(player)


# ---------------------------------------------------------------------------
# Start / advance
# ---------------------------------------------------------------------------
@router.post("/{game_id}/start", response_model=StartGameResponse)
def start_game(
    game_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Start a setup game; adds one balanced AI opponent for a solo human."""
    game = _get_game_or_404(db, game_id)
    if not _can_manage_game(game, current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the game creator or an admin/gm can start this game",
        )
    if game.status != "setup":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Game is not in setup status",
        )

    players = db.query(Player).filter(Player.game_id == game_id).all()
    human_players = [
        p
        for p in players
        if not p.is_ai
    ]
    if len(human_players) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Game requires at least 1 human player to start",
        )

    ai_players_added = 0
    try:
        if len(human_players) == 1:
            AIService(db).create_ai_player(
                game_id=game_id,
                role="genco",
                strategy="balanced",
                company_name="AI Balanced",
                commit=False,
            )
            ai_players_added = 1

        game.status = "in_progress"
        game.current_turn = 1
        game.last_processed_turn = None
        db.commit()
        db.refresh(game)
    except Exception:
        db.rollback()
        raise

    return StartGameResponse(game=_game_detail(game), ai_players_added=ai_players_added)


@router.post("/{game_id}/advance_turn", response_model=AdvanceTurnResponse)
def advance_turn(
    game_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Process the current turn: AI bids, 24h clearing, settlement, events."""
    game = _get_game_or_404(db, game_id)
    if not _can_manage_game(game, current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the game creator or an admin/gm can advance turns",
        )
    if game.status != "in_progress":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Game is not in progress"
        )

    try:
        result = TurnService(db).advance_turn(game_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    return AdvanceTurnResponse(
        turn=result["turn"],
        processed_turn=result["processed_turn"],
        status=result["status"],
        market_results_count=result["market_results_count"],
        events=[
            {
                "event_type": event["event_type"],
                "severity": event["severity"],
                "description": event["description"],
            }
            for event in result["events"]
        ],
        game=_game_detail(result["game"]),
    )


# ---------------------------------------------------------------------------
# Events / my player
# ---------------------------------------------------------------------------
@router.get("/{game_id}/events", response_model=List[EventInfo])
def get_game_events(
    game_id: int,
    turn: Optional[int] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List game events newest first, optionally filtered by turn."""
    _get_game_or_404(db, game_id)
    query = db.query(Event).filter(Event.game_id == game_id)
    if turn is not None:
        query = query.filter(Event.turn == turn)
    events = query.order_by(Event.id.desc()).all()
    return [EventInfo.model_validate(event) for event in events]


@router.get("/{game_id}/my-player", response_model=MyPlayerResponse)
def get_my_player(
    game_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return the current user's player and generators for a game."""
    _get_game_or_404(db, game_id)
    player = (
        db.query(Player)
        .filter(Player.game_id == game_id, Player.user_id == current_user.id)
        .first()
    )
    if not player:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Player not found for this game"
        )
    generators = (
        db.query(Generator)
        .filter(Generator.player_id == player.id, Generator.game_id == game_id)
        .order_by(Generator.id.asc())
        .all()
    )
    return MyPlayerResponse(
        player=_player_info(player),
        generators=[_generator_info(generator) for generator in generators],
    )
