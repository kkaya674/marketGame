"""Tests for authentication endpoints."""
import pytest
from fastapi.testclient import TestClient


def test_register_user(test_client):
    """Test user registration."""
    response = test_client.post(
        "/api/v1/auth/register",
        json={
            "username": "newuser",
            "email": "newuser@example.com",
            "password": "securepass123",
            "role": "genco"
        }
    )
    
    assert response.status_code == 201
    data = response.json()
    assert "access_token" in data
    assert data["user"]["username"] == "newuser"
    assert data["user"]["email"] == "newuser@example.com"
    assert "hashed_password" not in data["user"]


def test_register_duplicate_username(test_client, test_db):
    """Test registration with existing username fails."""
    from app.models import User
    from app.utils.security import hash_password
    
    # Create existing user
    existing_user = User(
        username="existing",
        email="existing@example.com",
        hashed_password=hash_password("password"),
        role="genco"
    )
    test_db.add(existing_user)
    test_db.commit()
    
    response = test_client.post(
        "/api/v1/auth/register",
        json={
            "username": "existing",
            "email": "different@example.com",
            "password": "password123"
        }
    )
    
    assert response.status_code == 400
    assert "already exists" in response.json()["detail"].lower()


def test_login_success(test_client, test_db):
    """Test successful login."""
    from app.models import User
    from app.utils.security import hash_password
    
    # Create test user
    user = User(
        username="testuser",
        email="test@example.com",
        hashed_password=hash_password("testpass123"),
        role="genco"
    )
    test_db.add(user)
    test_db.commit()
    
    response = test_client.post(
        "/api/v1/auth/login",
        data={
            "username": "testuser",
            "password": "testpass123"
        }
    )
    
    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"
    assert data["user"]["username"] == "testuser"


def test_login_wrong_password(test_client, test_db):
    """Test login with wrong password."""
    from app.models import User
    from app.utils.security import hash_password
    
    user = User(
        username="testuser",
        email="test@example.com",
        hashed_password=hash_password("correctpass"),
        role="genco"
    )
    test_db.add(user)
    test_db.commit()
    
    response = test_client.post(
        "/api/v1/auth/login",
        data={
            "username": "testuser",
            "password": "wrongpass"
        }
    )
    
    assert response.status_code == 401
    assert "incorrect" in response.json()["detail"].lower()


def test_get_current_user(test_client, test_db):
    """Test getting current user profile."""
    from app.models import User
    from app.utils.security import hash_password
    
    # Create and login user
    user = User(
        username="authuser",
        email="auth@example.com",
        hashed_password=hash_password("password123"),
        role="genco"
    )
    test_db.add(user)
    test_db.commit()
    
    # Login to get token
    login_response = test_client.post(
        "/api/v1/auth/login",
        data={
            "username": "authuser",
            "password": "password123"
        }
    )
    token = login_response.json()["access_token"]
    
    # Get current user
    response = test_client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"}
    )
    
    assert response.status_code == 200
    data = response.json()
    assert data["username"] == "authuser"
    assert data["email"] == "auth@example.com"
    assert "hashed_password" not in data


def test_get_current_user_no_token(test_client):
    """Test getting current user without token fails."""
    response = test_client.get("/api/v1/auth/me")
    
    # FastAPI HTTPBearer returns 403 when no credentials provided
    assert response.status_code == 403
