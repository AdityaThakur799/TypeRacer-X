import logging
import os
import secrets
from functools import lru_cache
from pathlib import Path
from typing import List
from dotenv import load_dotenv
from pydantic_settings import BaseSettings, SettingsConfigDict

# Load backend/.env explicitly using python-dotenv (does not override host env vars like Render)
_ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=_ENV_PATH, override=False)

logger = logging.getLogger(__name__)

_INSECURE_DEFAULTS = {
    "",
    "dev-secret",
    "change-me",
    "your-strong-random-jwt-secret-min-32-chars",
    "change-this-super-secret-jwt-key-in-production",
    "typeverse-dev-secret-change-me-in-production-2026",
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(_ENV_PATH), env_file_encoding="utf-8", extra="ignore")

    APP_NAME: str = "TypeRacer X API"
    APP_ENV: str = "development"  # development | production
    DEBUG: bool = False
    ENABLE_DEMO_USER: bool = True
    DEMO_USER_PASSWORD: str = ""

    DATABASE_URL: str = "sqlite:///./typeverse.db"
    REDIS_URL: str = ""

    # In production (Render), JWT_SECRET_KEY MUST be provided via environment variable (32+ chars).
    JWT_SECRET_KEY: str = ""
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 60 * 24  # 24 hours

    # Exact frontend origin allowed by CORS (never "*").
    FRONTEND_URL: str = "http://127.0.0.1:5173"
    CORS_EXTRA_ORIGINS: str = ""

    RATE_LIMIT_ENABLED: bool = True

    @property
    def is_production(self) -> bool:
        return self.APP_ENV.lower() in ("prod", "production")

    @property
    def resolved_jwt_secret(self) -> str:
        val = (self.JWT_SECRET_KEY or os.getenv("JWT_SECRET_KEY", "")).strip()
        if self.is_production and (val in _INSECURE_DEFAULTS or len(val) < 32):
            raise RuntimeError(
                "JWT_SECRET_KEY must be set via environment variable (at least 32 characters) in production."
            )
        if not val:
            logger.warning(
                "JWT_SECRET_KEY is not set; using ephemeral development key. Set JWT_SECRET_KEY in backend/.env for persistent sessions."
            )
            return secrets.token_urlsafe(48)
        return val

    @property
    def cors_origin_list(self) -> List[str]:
        raw: List[str] = []
        if self.FRONTEND_URL:
            raw.append(self.FRONTEND_URL.strip().rstrip("/"))
        if not self.is_production and self.CORS_EXTRA_ORIGINS:
            raw.extend(o.strip().rstrip("/") for o in self.CORS_EXTRA_ORIGINS.split(",") if o.strip())
        cleaned = []
        for origin in raw:
            if origin == "*" or not origin.startswith(("http://", "https://")):
                continue
            if origin not in cleaned:
                cleaned.append(origin)
        return cleaned


@lru_cache()
def get_settings() -> Settings:
    s = Settings()
    if not s.JWT_SECRET_KEY:
        object.__setattr__(s, "JWT_SECRET_KEY", s.resolved_jwt_secret)
    elif s.is_production:
        _ = s.resolved_jwt_secret
    return s
