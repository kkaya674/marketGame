"""Test configuration and fixtures."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
# Import all models to ensure tables are created
from app.models import (
    User, Game, Player, Bus, Line, Generator,
    Load, Bid, MarketResult, Contract, Event
)


# Test database URL - in-memory SQLite
SQLALCHEMY_DATABASE_URL = "sqlite:///:memory:"

# Create test database engine
engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)

TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


@pytest.fixture
def test_db():
    """Create a fresh database for each test."""
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture
def test_client(test_db):
    """Create a test client with database override."""
    from main import app
    
    def override_get_db():
        try:
            yield test_db
        finally:
            test_db.close()
    
    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)
    yield client
    app.dependency_overrides.clear()


@pytest.fixture
def test_admin_user(test_db):
    """Create an admin user for testing."""
    from app.utils.security import hash_password
    
    user = User(
        username="admin_test",
        email="admin@test.com",
        hashed_password=hash_password("admin123"),
        role="admin"
    )
    test_db.add(user)
    test_db.commit()
    test_db.refresh(user)
    return user


@pytest.fixture
def test_gm_user(test_db):
    """Create a game master user for testing."""
    from app.utils.security import hash_password
    
    user = User(
        username="gm_test",
        email="gm@test.com",
        hashed_password=hash_password("gm123"),
        role="gm"
    )
    test_db.add(user)
    test_db.commit()
    test_db.refresh(user)
    return user


@pytest.fixture
def test_player_user(test_db):
    """Create a player user for testing."""
    from app.utils.security import hash_password
    
    user = User(
        username="player_test",
        email="player@test.com",
        hashed_password=hash_password("player123"),
        role="genco"
    )
    test_db.add(user)
    test_db.commit()
    test_db.refresh(user)
    return user


@pytest.fixture
def auth_headers_admin(test_client, test_admin_user):
    """Get authentication headers for admin user."""
    response = test_client.post(
        "/api/v1/auth/login",
        data={
            "username": "admin_test",
            "password": "admin123"
        }
    )
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def auth_headers_gm(test_client, test_gm_user):
    """Get authentication headers for game master user."""
    response = test_client.post(
        "/api/v1/auth/login",
        data={
            "username": "gm_test",
            "password": "gm123"
        }
    )
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def auth_headers_player(test_client, test_player_user):
    """Get authentication headers for player user."""
    response = test_client.post(
        "/api/v1/auth/login",
        data={
            "username": "player_test",
            "password": "player123"
        }
    )
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def game_id(test_db, test_admin_user):
    """Create a test game."""
    game = Game(
        name="Test Game",
        max_turns=24,
        current_turn=0,
        status="setup",
        created_by=test_admin_user.id
    )
    test_db.add(game)
    test_db.commit()
    test_db.refresh(game)
    return game.id
