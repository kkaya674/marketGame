"""Game management API endpoints."""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.middleware.auth import get_current_user, require_role
from app.models import Game, Player, User
from app.schemas import GameCreate, GameResponse, PlayerResponse, PlayerCreate

router = APIRouter(prefix="/api/v1/games", tags=["Games"])


@router.post("/create", response_model=GameResponse, status_code=status.HTTP_201_CREATED)
def create_game(
    game_create: GameCreate,
    current_user: User = Depends(require_role("admin", "gm")),
    db: Session = Depends(get_db)
):
    """
    Create a new game.
    
    Only admin and game master users can create games.
    Game starts in "setup" status.
    """
    game = Game(
        name=game_create.name,
        max_turns=game_create.max_turns,
        status="setup",
        created_by=current_user.id
    )
    db.add(game)
    db.commit()
    db.refresh(game)
    return game


@router.get("/{game_id}", response_model=GameResponse)
def get_game(
    game_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Get game details and state.
    
    Returns complete game state including players, network config, and current turn.
    """
    game = db.query(Game).filter(Game.id == game_id).first()
    if not game:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Game {game_id} not found"
        )
    return game


@router.post("/{game_id}/join", response_model=PlayerResponse)
def join_game(
    game_id: int,
    player_data: PlayerCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Join an existing game as a player.
    
    Allocates starting capital (€1M default) and creates player record.
    """
    game = db.query(Game).filter(Game.id == game_id).first()
    if not game:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Game {game_id} not found"
        )
    
    # Check if user is already a player in this game
    existing_player = db.query(Player).filter(
        Player.game_id == game_id,
        Player.user_id == current_user.id
    ).first()
    
    if existing_player:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User is already a player in this game"
        )
    
    # Create player with starting capital
    player = Player(
        game_id=game_id,
        user_id=current_user.id,
        company_name=player_data.company_name,
        role=player_data.role,
        cash_balance=1000000.0  # €1M starting capital
    )
    db.add(player)
    db.commit()
    db.refresh(player)
    return player


@router.post("/{game_id}/start", response_model=GameResponse)
def start_game(
    game_id: int,
    current_user: User = Depends(require_role("gm")),
    db: Session = Depends(get_db)
):
    """
    Start a game (change from setup to in_progress).
    
    Only game masters can start games.
    Requires: game exists, ≥2 players, game not already started.
    """
    game = db.query(Game).filter(Game.id == game_id).first()
    if not game:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Game {game_id} not found"
        )
    
    # Check if game is in setup status
    if game.status != "setup":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Game is not in setup status"
        )
    
    # Check if there are at least 2 players
    player_count = db.query(Player).filter(Player.game_id == game_id).count()
    if player_count < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Game requires at least 2 players to start"
        )
    
    game.status = "in_progress"
    game.current_turn = 1
    db.commit()
    db.refresh(game)
    return game


@router.post("/{game_id}/advance_turn", response_model=GameResponse)
def advance_turn(
    game_id: int,
    current_user: User = Depends(require_role("gm")),
    db: Session = Depends(get_db)
):
    """
    Advance game to next turn.
    
    Only game masters can advance turns.
    Triggers market clearing and settlement logic.
    """
    game = db.query(Game).filter(Game.id == game_id).first()
    if not game:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Game {game_id} not found"
        )
    
    # Check if game is running
    if game.status != "in_progress":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Game is not in progress"
        )
    
    # Check if max turns reached
    if game.current_turn >= game.max_turns:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Game has reached maximum turns"
        )
    
    # Advance turn
    game.current_turn += 1
    # TODO: Trigger market clearing, settlements, and stochastic events
    
    db.commit()
    db.refresh(game)
    return game
