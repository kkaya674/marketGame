"""Seed database with initial development data."""
import sys
from pathlib import Path

# Add project root to path
sys.path.insert(0, str(Path(__file__).parent.parent))

from app.db.database import SessionLocal, init_db
from app.models import User, Game, Bus, Line, Generator, Player
from app.utils.security import hash_password
from datetime import datetime


def seed_database():
    """Populate database with sample data for development."""
    
    # Initialize database
    init_db()
    
    db = SessionLocal()
    try:
        print("Seeding database...")
        
        # Create users
        admin = User(
            username="admin",
            email="admin@marketgame.com",
            hashed_password=hash_password("admin123"),
            role="admin"
        )
        
        gm_user = User(
            username="gamemaster",
            email="gm@marketgame.com",
            hashed_password=hash_password("gm123"),
            role="gm"
        )
        
        player1 = User(
            username="player1",
            email="player1@example.com",
            hashed_password=hash_password("player123"),
            role="genco"
        )
        
        player2 = User(
            username="player2",
            email="player2@example.com",
            hashed_password=hash_password("player123"),
            role="genco"
        )
        
        db.add_all([admin, gm_user, player1, player2])
        db.commit()
        print(f"✓ Created {4} users")
        
        # Create a sample game
        game = Game(
            name="Demo Game - 4-Zone Network",
            status="setup",
            current_turn=0,
            max_turns=30,
            created_by=gm_user.id,
            network_config='{"zones": 4, "buses": 8, "lines": 12}'
        )
        db.add(game)
        db.commit()
        print(f"✓ Created game: {game.name}")
        
        # Create network buses
        buses = [
            Bus(game_id=game.id, name="North-1", zone="North", voltage_kv=400.0),
            Bus(game_id=game.id, name="North-2", zone="North", voltage_kv=400.0),
            Bus(game_id=game.id, name="South-1", zone="South", voltage_kv=400.0),
            Bus(game_id=game.id, name="South-2", zone="South", voltage_kv=400.0),
        ]
        db.add_all(buses)
        db.commit()
        print(f"✓ Created {len(buses)} buses")
        
        # Create transmission lines
        lines = [
            Line(
                game_id=game.id,
                name="North-1 to North-2",
                from_bus_id=buses[0].id,
                to_bus_id=buses[1].id,
                length_km=50.0,
                max_capacity_mva=1000.0,
                status="online"
            ),
            Line(
                game_id=game.id,
                name="North-2 to South-1",
                from_bus_id=buses[1].id,
                to_bus_id=buses[2].id,
                length_km=100.0,
                max_capacity_mva=800.0,
                status="online"
            ),
            Line(
                game_id=game.id,
                name="South-1 to South-2",
                from_bus_id=buses[2].id,
                to_bus_id=buses[3].id,
                length_km=50.0,
                max_capacity_mva=1000.0,
                status="online"
            ),
        ]
        db.add_all(lines)
        db.commit()
        print(f"✓ Created {len(lines)} transmission lines")
        
        # Create players in the game
        game_player1 = Player(
            game_id=game.id,
            user_id=player1.id,
            company_name="PowerGen North",
            role="genco",
            cash_balance=1000000.0
        )
        
        game_player2 = Player(
            game_id=game.id,
            user_id=player2.id,
            company_name="Energy South",
            role="genco",
            cash_balance=1000000.0
        )
        
        db.add_all([game_player1, game_player2])
        db.commit()
        print(f"✓ Created {2} players in game")
        
        # Create sample generators
        generators = [
            Generator(
                game_id=game.id,
                player_id=game_player1.id,
                name="Coal Plant North",
                gen_type="Coal",
                capacity_mw=500.0,
                bus_id=buses[0].id,
                marginal_cost=35.0,
                co2_ton_per_mwh=0.95,
                status="online"
            ),
            Generator(
                game_id=game.id,
                player_id=game_player1.id,
                name="Wind Farm North",
                gen_type="Wind",
                capacity_mw=200.0,
                bus_id=buses[1].id,
                marginal_cost=0.0,
                co2_ton_per_mwh=0.0,
                availability=0.35,
                status="online"
            ),
            Generator(
                game_id=game.id,
                player_id=game_player2.id,
                name="Gas Plant South",
                gen_type="Gas",
                capacity_mw=400.0,
                bus_id=buses[2].id,
                marginal_cost=45.0,
                co2_ton_per_mwh=0.42,
                status="online"
            ),
            Generator(
                game_id=game.id,
                player_id=game_player2.id,
                name="Solar Farm South",
                gen_type="Solar",
                capacity_mw=150.0,
                bus_id=buses[3].id,
                marginal_cost=0.0,
                co2_ton_per_mwh=0.0,
                availability=0.25,
                status="online"
            ),
        ]
        db.add_all(generators)
        db.commit()
        print(f"✓ Created {len(generators)} generators")
        
        print("\n✅ Database seeded successfully!")
        print(f"\nTest credentials:")
        print(f"  Admin: admin / admin123")
        print(f"  GM: gamemaster / gm123")
        print(f"  Player1: player1 / player123")
        print(f"  Player2: player2 / player123")
        
    except Exception as e:
        print(f"❌ Error seeding database: {e}")
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
