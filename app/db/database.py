"""Database connection and session management."""

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

from app.config.settings import settings


def normalize_database_url(url: str) -> str:
    """Normalize DATABASE_URL values for SQLAlchemy.

    Railway/Heroku style ``postgres://`` URLs are converted to an explicit
    psycopg2 dialect URL so they work with SQLAlchemy 2.x. Plain
    ``postgresql://`` URLs are also pinned to psycopg2.
    """
    if not url or not url.strip():
        return "sqlite:///./marketgame.db"
    url = url.strip()
    if url.startswith("postgres://"):
        url = "postgresql+psycopg2://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg2://" + url[len("postgresql://") :]
    return url


DATABASE_URL = normalize_database_url(settings.database_url)
_IS_SQLITE = DATABASE_URL.startswith("sqlite")

_engine_kwargs: dict = {"echo": settings.debug}
if _IS_SQLITE:
    _engine_kwargs["connect_args"] = {"check_same_thread": False}
else:
    _engine_kwargs["pool_pre_ping"] = True

# Create SQLAlchemy engine
engine = create_engine(DATABASE_URL, **_engine_kwargs)

# Create SessionLocal class
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Create Base class for models
Base = declarative_base()


def get_db():
    """Dependency for getting database sessions."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """Initialize database - create all tables."""
    # Import models so they are registered on Base.metadata before create_all.
    import app.models  # noqa: F401

    Base.metadata.create_all(bind=engine)
