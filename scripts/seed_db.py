"""Seed database with initial development data.

Uses the same world-provisioning service as the API so the seeded game is
immediately playable (4-bus/3-line network, 24h demand for every turn, starter
generator portfolios for joined players).
"""
import sys
from pathlib import Path
from types import SimpleNamespace

# Add project root to path
sys.path.insert(0, str(Path(__file__).parent.parent))

from app.db.database import SessionLocal, init_db  # noqa: E402
from app.models import Game, User  # noqa: E402
from app.services.game_service import GameService  # noqa: E402
from app.utils.security import hash_password  # noqa: E402


def _get_or_create_user(db, username, email, password, role):
    user = db.query(User).filter(User.username == username).first()
    if user:
        return user
    user = User(
        username=username,
        email=email,
        hashed_password=hash_password(password),
        role=role,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def seed_database():
    """Populate database with sample data for development."""
    init_db()
    db = SessionLocal()
    try:
        print("Seeding database...")
        _get_or_create_user(db, "admin", "admin@marketgame.com", "admin123", "admin")
        gm_user = _get_or_create_user(db, "gamemaster", "gm@marketgame.com", "gm123", "gm")
        player1 = _get_or_create_user(db, "player1", "player1@example.com", "player123", "genco")
        player2 = _get_or_create_user(db, "player2", "player2@example.com", "player123", "genco")
        print("✓ Users ready (admin, gamemaster, player1, player2)")

        existing_game = db.query(Game).filter(Game.name == "Demo Game - 4-Zone Network").first()
        if existing_game:
            print(f"✓ Demo game already exists (id={existing_game.id})")
        else:
            game_service = GameService(db)
            game = game_service.create_game(
                gm_user.id,
                SimpleNamespace(
                    name="Demo Game - 4-Zone Network",
                    max_turns=24,
                    network_config={"zones": 4, "buses": 4, "lines": 3},
                ),
            )
            game_service.add_human_player(game, player1.id, "PowerGen North", "genco")
            game_service.add_human_player(game, player2.id, "Energy South", "genco")
            print(
                f"✓ Created game '{game.name}' (id={game.id}) with 4 buses, 3 lines, "
                "24h demand for 24 turns and starter generators"
            )

        print("\n✅ Database seeded successfully!")
        print("\nTest credentials:")
        print("  Admin: admin / admin123")
        print("  GM: gamemaster / gm123")
        print("  Player1: player1 / player123")
        print("  Player2: player2 / player123")
    except Exception as e:
        print(f"❌ Error seeding database: {e}")
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
