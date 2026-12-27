"""Main application entry point for Electricity Market Simulation Game."""
import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy.orm import Session

from app import __version__
from app.config.settings import settings
from app.routes import analytics, auth, financial, games, market, network, portfolio

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO)

# Directory served as the static SPA (Nova owns frontend/; may be absent until merged).
FRONTEND_DIR = Path(__file__).resolve().parent / "frontend"
_RESERVED_PREFIXES = ("api", "docs", "redoc", "openapi.json", "health")


def bootstrap_admin(db: Session):
    """Optionally create a bootstrap admin from environment variables.

    Requires BOOTSTRAP_ADMIN_USERNAME, BOOTSTRAP_ADMIN_PASSWORD and
    BOOTSTRAP_ADMIN_EMAIL. Idempotent: does nothing if the user already exists.
    """
    username = (settings.bootstrap_admin_username or "").strip()
    password = settings.bootstrap_admin_password or ""
    email = (settings.bootstrap_admin_email or "").strip()
    if not (username and password and email):
        return None

    from app.models import User
    from app.utils.security import hash_password

    existing = (
        db.query(User)
        .filter((User.username == username) | (User.email == email))
        .first()
    )
    if existing:
        return existing

    user = User(
        username=username,
        email=email,
        hashed_password=hash_password(password),
        role="admin",
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    logger.info("Bootstrap admin user '%s' created", username)
    return user


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup/shutdown lifecycle hooks."""
    if (
        settings.bootstrap_admin_username
        and settings.bootstrap_admin_password
        and settings.bootstrap_admin_email
    ):
        from app.db.database import SessionLocal

        db = SessionLocal()
        try:
            bootstrap_admin(db)
        except Exception as exc:  # pragma: no cover - best-effort bootstrap
            db.rollback()
            logger.warning("Bootstrap admin skipped: %s", exc)
        finally:
            db.close()
    yield


app = FastAPI(
    title="Electricity Market Simulation Game",
    description="A realistic electricity market trading simulation platform",
    version=__version__,
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# Restrict Host headers when configured (ALLOWED_HOSTS defaults to "*").
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=settings.allowed_hosts_list,
)

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API routers
app.include_router(auth.router)
app.include_router(games.router)
app.include_router(market.router)
app.include_router(portfolio.router)
app.include_router(network.router)
app.include_router(financial.router)
app.include_router(analytics.router)


# ---------------------------------------------------------------------------
# Frontend static hosting helpers
# ---------------------------------------------------------------------------
def _frontend_root() -> Path:
    return FRONTEND_DIR.resolve()


def _safe_frontend_file(*parts: str) -> Optional[Path]:
    """Return a file inside FRONTEND_DIR, preventing path traversal."""
    root = _frontend_root()
    try:
        candidate = (root.joinpath(*parts)).resolve()
        if not candidate.is_relative_to(root):
            return None
        if candidate.is_file():
            return candidate
    except (OSError, ValueError):
        return None
    return None


# ---------------------------------------------------------------------------
# Root / health / frontend
# ---------------------------------------------------------------------------
@app.get("/", include_in_schema=False)
async def root():
    """Serve frontend/index.html when built; otherwise return JSON API info."""
    index = _safe_frontend_file("index.html")
    if index:
        return FileResponse(index, media_type="text/html")
    return {
        "service": "electricity-market-game",
        "version": __version__,
        "description": "Electricity Market Simulation Game API",
        "docs": "/docs",
        "health": "/health",
    }


@app.get("/health")
async def health_check():
    """Health check endpoint (always JSON, used by Railway)."""
    return {
        "status": "healthy",
        "service": "electricity-market-game",
        "version": __version__,
    }


@app.get("/styles.css", include_in_schema=False)
async def frontend_styles():
    """Serve frontend/styles.css at the root path."""
    file_path = _safe_frontend_file("styles.css")
    if not file_path:
        raise HTTPException(status_code=404, detail="Not Found")
    return FileResponse(file_path, media_type="text/css")


@app.get("/app.js", include_in_schema=False)
async def frontend_app_js():
    """Serve frontend/app.js at the root path."""
    file_path = _safe_frontend_file("app.js")
    if not file_path:
        raise HTTPException(status_code=404, detail="Not Found")
    return FileResponse(file_path, media_type="application/javascript")


@app.get("/static/{asset_path:path}", include_in_schema=False)
async def frontend_static(asset_path: str):
    """Serve files referenced as ./static/... from frontend/ (or frontend/static/)."""
    file_path = _safe_frontend_file("static", asset_path) or _safe_frontend_file(asset_path)
    if not file_path:
        raise HTTPException(status_code=404, detail="Not Found")
    return FileResponse(file_path)


@app.get("/{full_path:path}", include_in_schema=False)
async def spa_fallback(full_path: str):
    """SPA fallback for non-API GET paths when frontend/index.html exists."""
    first_segment = full_path.split("/", 1)[0]
    if first_segment in _RESERVED_PREFIXES:
        raise HTTPException(status_code=404, detail="Not Found")
    index = _safe_frontend_file("index.html")
    if index:
        return FileResponse(index, media_type="text/html")
    raise HTTPException(status_code=404, detail="Not Found")


# ---------------------------------------------------------------------------
# Error handling
# ---------------------------------------------------------------------------
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Return contract-style {"detail": "message"} for schema validation errors."""
    errors = exc.errors()
    if errors:
        first = errors[0]
        loc_parts = [str(part) for part in first.get("loc", ()) if part != "body"]
        location = ".".join(loc_parts)
        message = first.get("msg", "Invalid request")
        detail = f"{location}: {message}" if location else message
    else:
        detail = "Invalid request"
    return JSONResponse(status_code=422, content={"detail": detail})


@app.exception_handler(Exception)
async def global_exception_handler(request, exc):
    """Global exception handler for unhandled errors (never leaks internals)."""
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error"},
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=settings.debug)
