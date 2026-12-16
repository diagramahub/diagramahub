"""
Core configuration module for Diagramahub backend.
Manages environment variables and application settings.
"""

import logging
import re
from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger(__name__)

# Placeholders our templates and docs show as JWT_SECRET: each installation needs
# its own value.
_PUBLISHED_JWT_SECRET = re.compile(r"<.*>|your[-_].*|tu[-_]secret.*|.*change[-_]this.*", re.I)
MIN_JWT_SECRET_LENGTH = 32


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    # Project Info
    PROJECT_NAME: str = "Diagramahub"
    VERSION: str = "0.9.3"
    API_V1_PREFIX: str = "/api/v1"

    # Global request body limit (bytes). Generous on purpose: freehand
    # drawings are stored as JSON and can legitimately reach a few MB.
    MAX_REQUEST_BODY_BYTES: int = 5 * 1024 * 1024
    # Project import uploads (ZIP or loose files) get a larger budget than the
    # global body limit, plus caps on what an archive may expand to.
    MAX_IMPORT_UPLOAD_BYTES: int = 20 * 1024 * 1024
    MAX_IMPORT_FILES: int = 500
    MAX_IMPORT_UNCOMPRESSED_BYTES: int = 50 * 1024 * 1024

    # Images placed on freehand diagrams (stored apart from the scene JSON).
    # Largest accepted image, and most images one diagram keeps (unused ones are
    # collected before an upload is refused).
    DIAGRAM_FILE_MAX_BYTES: int = 3 * 1024 * 1024
    DIAGRAM_FILES_MAX_PER_DIAGRAM: int = 100

    # Community: anyone (signed in or not) can browse publications, open them
    # and read their comments. False keeps the whole community behind sign-in
    # (e.g. a private company instance). Anything that saves still needs sign-in.
    COMMUNITY_PUBLIC: bool = True
    # Most diagrams one user can publish in 24 hours (0 = no limit). Published
    # diagrams don't count toward the plan's diagram limit, so this keeps the
    # Community from being used as free storage. Admins are exempt.
    COMMUNITY_MAX_PUBLICATIONS_PER_DAY: int = 20

    # About page: the open-source repository whose GitHub stars and forks it shows
    # (asked by the server, cached for an hour). False hides them (no outbound call).
    GITHUB_REPOSITORY: str = "diagramahub/diagramahub"
    GITHUB_STATS_ENABLED: bool = True

    # MongoDB
    MONGO_URI: str = "mongodb://mongodb:27017"
    DATABASE_NAME: str = "diagramahub"

    # Security
    JWT_SECRET: str
    JWT_ALGORITHM: str = "HS256"

    @field_validator("JWT_SECRET")
    @classmethod
    def _refuse_published_jwt_secret(cls, value: str) -> str:
        """Refuse template values; warn about short ones so upgrades keep starting."""
        if not value.strip() or _PUBLISHED_JWT_SECRET.fullmatch(value.strip()):
            raise ValueError(
                "JWT_SECRET is empty or a template value. Set a random one, "
                "e.g. the output of: openssl rand -base64 32"
            )
        if len(value) < MIN_JWT_SECRET_LENGTH:
            logger.warning(
                "JWT_SECRET is shorter than %d characters; "
                "replace it (every session will be signed out)",
                MIN_JWT_SECRET_LENGTH,
            )
        return value

    # Unused: session lifetimes are fixed in the login flows (see users/ and
    # oauth/). Kept so existing .env files that still set it keep loading.
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    AI_ENCRYPTION_KEY: str | None = None  # For encrypting AI provider API keys
    # Key rotation: comma-separated keys that were AI_ENCRYPTION_KEY before. They
    # still decrypt existing data; new data is always encrypted with the current
    # key. Re-encrypt with `python -m scripts.rotate_encryption_key --apply`, then
    # remove them.
    AI_ENCRYPTION_KEY_PREVIOUS: str = ""

    @property
    def previous_encryption_keys(self) -> list[str]:
        """Parse AI_ENCRYPTION_KEY_PREVIOUS into a list (empty entries dropped)."""
        return [k.strip() for k in self.AI_ENCRYPTION_KEY_PREVIOUS.split(",") if k.strip()]

    # CORS - use FRONTEND_URL as default origin, override with comma-separated URLs
    BACKEND_CORS_ORIGINS: str = ""

    @property
    def cors_origins(self) -> list[str]:
        """Parse CORS origins from a comma-separated string. Falls back to FRONTEND_URL.

        A JSON-style list (``["https://a.com","https://b.com"]``), the format older
        ``.env`` templates shipped, is accepted too: brackets and quotes are stripped
        instead of ending up inside the origins and breaking every CORS check.
        """
        v = self.BACKEND_CORS_ORIGINS.strip()
        if v.startswith("[") and v.endswith("]"):
            v = v[1:-1]
        origins = [origin.strip().strip("\"'").strip() for origin in v.split(",")]
        origins = [origin for origin in origins if origin]
        return origins or [self.FRONTEND_URL]

    # Frontend URL (for Stripe redirects)
    FRONTEND_URL: str = "http://localhost:5173"

    # Kroki (server-side diagram rendering)
    KROKI_URL: str = "http://kroki:8000"

    # App environment
    APP_ENV: str = "production"

    # Sentry (optional)
    SENTRY_DSN: str | None = None
    SENTRY_TRACES_SAMPLE_RATE: float = 0.1
    SENTRY_ENABLE_LOGS: bool = True

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", case_sensitive=True
    )


@lru_cache
def get_settings() -> Settings:
    """Get cached settings instance."""
    return Settings()


settings = get_settings()
