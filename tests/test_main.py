"""Tests for main application and health endpoints."""
import pytest
from fastapi.testclient import TestClient


def test_health_endpoint():
    """Test health check endpoint returns 200 OK."""
    from main import app
    
    client = TestClient(app)
    response = client.get("/health")
    
    assert response.status_code == 200
    assert response.json() == {
        "status": "healthy",
        "service": "electricity-market-game",
        "version": "0.1.0"
    }


def test_root_endpoint():
    """Test root endpoint redirects or provides API info."""
    from main import app
    
    client = TestClient(app)
    response = client.get("/")
    
    assert response.status_code == 200
    data = response.json()
    assert "service" in data
    assert "version" in data
