"""Tests for User model."""
import pytest
from sqlalchemy.exc import IntegrityError

from app.models.user import User
from app.utils.security import hash_password


def test_create_user(test_db):
    """Test creating a user with hashed password."""
    user = User(
        username="testuser",
        email="test@example.com",
        hashed_password=hash_password("password123"),
        role="genco"
    )
    test_db.add(user)
    test_db.commit()
    
    assert user.id is not None
    assert user.username == "testuser"
    assert user.email == "test@example.com"
    assert user.role == "genco"
    assert user.created_at is not None


def test_user_unique_username(test_db):
    """Test that username must be unique."""
    user1 = User(
        username="duplicate",
        email="user1@example.com",
        hashed_password=hash_password("pass123"),
        role="genco"
    )
    test_db.add(user1)
    test_db.commit()
    
    user2 = User(
        username="duplicate",
        email="user2@example.com",
        hashed_password=hash_password("pass456"),
        role="trader"
    )
    test_db.add(user2)
    
    with pytest.raises(IntegrityError):
        test_db.commit()


def test_user_unique_email(test_db):
    """Test that email must be unique."""
    user1 = User(
        username="user1",
        email="duplicate@example.com",
        hashed_password=hash_password("pass123"),
        role="genco"
    )
    test_db.add(user1)
    test_db.commit()
    
    user2 = User(
        username="user2",
        email="duplicate@example.com",
        hashed_password=hash_password("pass456"),
        role="trader"
    )
    test_db.add(user2)
    
    with pytest.raises(IntegrityError):
        test_db.commit()
