"""Tests for static frontend hosting, configuration safety, DB helpers and bootstrap."""

import asyncio
import json
from types import SimpleNamespace

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect
from sqlalchemy.pool import StaticPool

import app.db.database as database
from app.config.settings import Settings, settings
from app.models import User
from app.utils.security import verify_password


# ---------------------------------------------------------------------------
# Static hosting / SPA fallback
# ---------------------------------------------------------------------------
def test_root_health_and_spa_fallback_without_frontend(monkeypatch, tmp_path):
    import main as main_module

    monkeypatch.setattr(main_module, "FRONTEND_DIR", tmp_path / "frontend")
    client = TestClient(main_module.app)

    # JSON root fallback when frontend/index.html does not exist
    root = client.get("/")
    assert root.status_code == 200
    data = root.json()
    assert data["service"] == "electricity-market-game"
    assert data["version"] == "0.2.0"
    assert data["docs"] == "/docs"
    assert data["health"] == "/health"

    # Frontend assets absent -> JSON 404 (not HTML)
    for path in ("/styles.css", "/app.js", "/static/logo.png", "/some/spa/route"):
        resp = client.get(path)
        assert resp.status_code == 404
        assert resp.json()["detail"] == "Not Found"

    # Health always JSON
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json() == {
        "status": "healthy",
        "service": "electricity-market-game",
        "version": "0.2.0",
    }

    # Docs/OpenAPI are never swallowed by SPA fallback
    assert client.get("/docs").status_code == 200
    assert client.get("/redoc").status_code == 200
    openapi = client.get("/openapi.json")
    assert openapi.status_code == 200
    assert "/health" in openapi.json()["paths"]

    # Unknown API path stays JSON 404
    api_404 = client.get("/api/v1/does-not-exist")
    assert api_404.status_code == 404
    assert api_404.headers["content-type"].startswith("application/json")
    assert api_404.json()["detail"] == "Not Found"


def test_frontend_hosting_when_present(monkeypatch, tmp_path):
    import main as main_module

    frontend = tmp_path / "frontend"
    (frontend / "static").mkdir(parents=True)
    (frontend / "index.html").write_text("<html><body>MarketGame SPA</body></html>")
    (frontend / "styles.css").write_text("body { color: #123456; }")
    (frontend / "app.js").write_text("console.log('marketgame');")
    (frontend / "static" / "logo.txt").write_text("LOGO-FROM-STATIC-DIR")
    (frontend / "extra.txt").write_text("EXTRA-FROM-FRONTEND-ROOT")
    secret = tmp_path / "secret.txt"
    secret.write_text("TOP-SECRET-OUTSIDE-FRONTEND")

    monkeypatch.setattr(main_module, "FRONTEND_DIR", frontend)
    client = TestClient(main_module.app)

    # GET / serves frontend/index.html
    root = client.get("/")
    assert root.status_code == 200
    assert root.headers["content-type"].startswith("text/html")
    assert "MarketGame SPA" in root.text

    # Root static assets
    css = client.get("/styles.css")
    assert css.status_code == 200
    assert css.headers["content-type"].startswith("text/css")
    assert "#123456" in css.text

    js = client.get("/app.js")
    assert js.status_code == 200
    assert "javascript" in js.headers["content-type"]
    assert "marketgame" in js.text

    # /static/{path} serves frontend/static/{path} and falls back to frontend/{path}
    logo = client.get("/static/logo.txt")
    assert logo.status_code == 200 and logo.text == "LOGO-FROM-STATIC-DIR"
    extra = client.get("/static/extra.txt")
    assert extra.status_code == 200 and extra.text == "EXTRA-FROM-FRONTEND-ROOT"

    # Missing static asset -> 404 JSON, not the SPA HTML
    missing = client.get("/static/missing.png")
    assert missing.status_code == 404
    assert missing.json()["detail"] == "Not Found"

    # SPA catch-all for non-API unknown GET paths
    spa = client.get("/games/42/leaderboard")
    assert spa.status_code == 200
    assert "MarketGame SPA" in spa.text

    # Never swallow API, health, docs, openapi, redoc
    api_404 = client.get("/api/v1/nope")
    assert api_404.status_code == 404
    assert "MarketGame SPA" not in api_404.text
    assert api_404.json()["detail"] == "Not Found"

    health = client.get("/health")
    assert health.json()["status"] == "healthy"
    assert "MarketGame SPA" not in health.text

    docs = client.get("/docs")
    assert docs.status_code == 200
    assert "swagger" in docs.text.lower()
    openapi = client.get("/openapi.json")
    assert openapi.status_code == 200 and "paths" in openapi.json()

    # Path traversal outside the frontend root is rejected
    assert main_module._safe_frontend_file("..", "secret.txt") is None
    assert main_module._safe_frontend_file("static", "..", "..", "secret.txt") is None
    traversal = client.get("/static/%2e%2e/secret.txt")
    assert traversal.status_code == 404
    assert "TOP-SECRET-OUTSIDE-FRONTEND" not in traversal.text


# ---------------------------------------------------------------------------
# Settings / secret handling
# ---------------------------------------------------------------------------
def test_settings_secret_key_safety_and_lists():
    dev_placeholder = "dev-secret-key-change-in-production-min-32-characters"
    # In production mode a placeholder/empty secret is replaced with a random one
    prod = Settings(secret_key=dev_placeholder, debug=False, _env_file=None)
    assert prod.secret_key != dev_placeholder
    assert len(prod.secret_key) >= 40
    other = Settings(secret_key="", debug=False, _env_file=None)
    assert other.secret_key not in ("", dev_placeholder)
    assert other.secret_key != prod.secret_key

    # Debug mode keeps the documented development key
    debug = Settings(secret_key=dev_placeholder, debug=True, _env_file=None)
    assert debug.secret_key == dev_placeholder

    # Explicit strong key is preserved
    strong = "s" * 48
    custom = Settings(secret_key=strong, debug=False, _env_file=None)
    assert custom.secret_key == strong

    # List parsing / defaults
    parsed = Settings(
        secret_key=strong,
        allowed_hosts="example.com, api.example.com,",
        cors_origins="http://a.test, http://b.test ",
        _env_file=None,
    )
    assert parsed.allowed_hosts_list == ["example.com", "api.example.com"]
    assert parsed.cors_origins_list == ["http://a.test", "http://b.test"]
    wildcard = Settings(secret_key=strong, allowed_hosts="   ", _env_file=None)
    assert wildcard.allowed_hosts_list == ["*"]


# ---------------------------------------------------------------------------
# Database URL normalization and DB helpers
# ---------------------------------------------------------------------------
def test_normalize_database_url_variants():
    assert database.normalize_database_url("postgres://u:p@host:5432/db") == (
        "postgresql+psycopg2://u:p@host:5432/db"
    )
    assert database.normalize_database_url("postgresql://u:p@host/db?sslmode=require") == (
        "postgresql+psycopg2://u:p@host/db?sslmode=require"
    )
    assert database.normalize_database_url("postgresql+psycopg2://u:p@host/db") == (
        "postgresql+psycopg2://u:p@host/db"
    )
    assert database.normalize_database_url("sqlite:///./test.db") == "sqlite:///./test.db"
    assert database.normalize_database_url("") == "sqlite:///./marketgame.db"
    assert database.normalize_database_url("   ") == "sqlite:///./marketgame.db"


def test_get_db_and_init_db(monkeypatch):
    # get_db yields a session and closes it afterwards
    generator = database.get_db()
    db = next(generator)
    assert db is not None
    try:
        next(generator)
        raise AssertionError("get_db should only yield once")
    except StopIteration:
        pass

    # init_db creates all model tables on the configured engine
    test_engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    monkeypatch.setattr(database, "engine", test_engine)
    database.init_db()
    tables = set(inspect(test_engine).get_table_names())
    assert {
        "users", "games", "players", "buses", "lines", "generators", "loads",
        "bids", "market_results", "contracts", "events", "transactions",
        "power_flow_results",
    }.issubset(tables)


# ---------------------------------------------------------------------------
# Bootstrap admin
# ---------------------------------------------------------------------------
def test_bootstrap_admin_idempotent(test_db, monkeypatch):
    from main import bootstrap_admin

    # Unset -> no-op
    monkeypatch.setattr(settings, "bootstrap_admin_username", None)
    monkeypatch.setattr(settings, "bootstrap_admin_password", None)
    monkeypatch.setattr(settings, "bootstrap_admin_email", None)
    assert bootstrap_admin(test_db) is None
    assert test_db.query(User).count() == 0

    monkeypatch.setattr(settings, "bootstrap_admin_username", "rootadmin")
    monkeypatch.setattr(settings, "bootstrap_admin_password", "rootpass123")
    monkeypatch.setattr(settings, "bootstrap_admin_email", "root@example.com")
    user = bootstrap_admin(test_db)
    assert user is not None
    assert user.username == "rootadmin"
    assert user.email == "root@example.com"
    assert user.role == "admin"
    assert verify_password("rootpass123", user.hashed_password)

    # Second call is idempotent (no duplicate, same user)
    again = bootstrap_admin(test_db)
    assert again.id == user.id
    assert test_db.query(User).count() == 1

    # Existing conflicting username also prevents duplicate creation
    monkeypatch.setattr(settings, "bootstrap_admin_username", "rootadmin")
    monkeypatch.setattr(settings, "bootstrap_admin_email", "different@example.com")
    assert bootstrap_admin(test_db).id == user.id
    assert test_db.query(User).count() == 1


# ---------------------------------------------------------------------------
# Global exception handler does not leak internals
# ---------------------------------------------------------------------------
def test_global_exception_handler_hides_details():
    import main as main_module

    request = SimpleNamespace(method="GET", url=SimpleNamespace(path="/boom"))
    response = asyncio.run(
        main_module.global_exception_handler(request, RuntimeError("SUPER-SECRET-INTERNAL"))
    )
    assert response.status_code == 500
    body = json.loads(response.body)
    assert body == {"detail": "Internal server error"}
    assert b"SUPER-SECRET-INTERNAL" not in response.body
