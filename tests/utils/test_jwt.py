"""Tests for JWT token utilities."""
import pytest
from datetime import timedelta
from jose import jwt, JWTError

from app.utils.jwt_utils import create_access_token, verify_token
from app.config.settings import settings


def test_create_access_token():
    """Test JWT token creation."""
    data = {"user_id": 1, "username": "testuser", "role": "genco"}
    token = create_access_token(data)
    
    assert token is not None
    assert isinstance(token, str)
    
    # Verify token can be decoded
    payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    assert payload["user_id"] == 1
    assert payload["username"] == "testuser"
    assert payload["role"] == "genco"
    assert "exp" in payload


def test_verify_token_valid():
    """Test verifying a valid token."""
    data = {"user_id": 1, "username": "testuser", "role": "genco"}
    token = create_access_token(data)
    
    payload = verify_token(token)
    assert payload is not None
    assert payload["user_id"] == 1
    assert payload["username"] == "testuser"


def test_verify_token_invalid():
    """Test verifying an invalid token."""
    bad_token = "invalid.token.here"
    
    payload = verify_token(bad_token)
    assert payload is None


def test_token_expiration():
    """Test token with custom expiration."""
    data = {"user_id": 1, "username": "testuser"}
    # Create token with very short expiration
    token = create_access_token(data, expires_delta=timedelta(seconds=-1))
    
    payload = verify_token(token)
    # Token should be expired and verification should return None
    assert payload is None
