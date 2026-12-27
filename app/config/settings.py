"""Application configuration settings."""

import logging
import secrets
from typing import List, Optional

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger(__name__)

# Known development placeholder values that must never be used to sign tokens in
# non-debug (production) mode.
_INSECURE_SECRET_KEYS = {
    "",
    "dev-secret-key-change-in-production-min-32-characters",
    "your-secret-key-here-change-in-production-min-32-chars",
    "change-me-generate-a-random-48-byte-secret",
}


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    # Database Configuration
    database_url: str = "sqlite:///./marketgame.db"

    # Security Settings
    secret_key: str = "dev-secret-key-change-in-production-min-32-characters"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 1440  # 24 hours

    # Application Settings
    debug: bool = False
    # Comma separated list; "*" allows any Host header (default so Railway's
    # generated domains work without extra configuration). Restrict in
    # production by setting ALLOWED_HOSTS.
    allowed_hosts: str = "*"
    cors_origins: str = (
        "http://localhost:3000,http://localhost:8000,"
        "http://127.0.0.1:3000,http://127.0.0.1:8000"
    )

    # Game Settings
    default_starting_cash: float = 1000000.0  # €1M
    default_max_turns: int = 24

    # Optional bootstrap admin (applied on startup when all three are set)
    bootstrap_admin_username: Optional[str] = None
    bootstrap_admin_password: Optional[str] = None
    bootstrap_admin_email: Optional[str] = None

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", case_sensitive=False, extra="ignore"
    )

    @model_validator(mode="after")
    def _ensure_safe_secret_key(self) -> "Settings":
        """Never sign tokens with a publicly known default in production.

        When no strong SECRET_KEY is provided outside debug mode we generate an
        ephemeral random key for this process and log a warning. Tokens issued
        before a restart will be invalidated, so production deployments should
        set SECRET_KEY explicitly.
        """
        if self.secret_key in _INSECURE_SECRET_KEYS:
            if self.debug:
                self.secret_key = "dev-secret-key-change-in-production-min-32-characters"
            else:
                self.secret_key = secrets.token_urlsafe(48)
                logger.warning(
                    "SECRET_KEY is not set (or uses the development placeholder); "
                    "generated an ephemeral signing key for this process. Set "
                    "SECRET_KEY in production to keep sessions valid across restarts."
                )
        return self

    @property
    def cors_origins_list(self) -> List[str]:
        """Convert cors_origins string to a normalized list."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def allowed_hosts_list(self) -> List[str]:
        """Convert allowed_hosts string to a normalized list."""
        hosts = [host.strip() for host in self.allowed_hosts.split(",") if host.strip()]
        return hosts or ["*"]


# Global settings instance
settings = Settings()
