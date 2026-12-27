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
        "version": "0.2.0",
    }


def test_root_endpoint(monkeypatch, tmp_path):
    """Root serves JSON API info when the frontend directory is absent."""
    import main as main_module

    monkeypatch.setattr(main_module, "FRONTEND_DIR", tmp_path / "frontend")
    client = TestClient(main_module.app)
    response = client.get("/")

    assert response.status_code == 200
    data = response.json()
    assert data["service"] == "electricity-market-game"
    assert "version" in data
