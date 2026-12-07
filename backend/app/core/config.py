from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BASE_DIR / ".env", env_prefix="MESA_", extra="ignore")

    environment: str = "development"
    database_url: str = "postgresql+psycopg://mesa@127.0.0.1:5544/mesa"
    secret_key: str = "dev-only-change-me-dev-only-change-me-0000"  # noqa: S105 (refused in prod)
    access_token_minutes: int = 60 * 12
    cookie_secure: bool = False
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    media_dir: Path = BASE_DIR / "media"
    frontend_dist: Path | None = None
    max_upload_bytes: int = 5 * 1024 * 1024
    # Public portfolio demo only: lets the sign-in page list the demo accounts.
    show_demo_logins: bool = False

    @field_validator("database_url")
    @classmethod
    def _use_psycopg_driver(cls, v: str) -> str:
        # Hosts (Render, Neon, Railway…) hand out postgres:// URLs; SQLAlchemy needs the driver named.
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+psycopg://" + v[len(prefix) :]
        return v

    @field_validator("database_url")
    @classmethod
    def _use_psycopg(cls, v: str) -> str:
        # Hosts (Render, Neon, Railway…) hand out postgres:// URLs; SQLAlchemy needs the driver named.
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+psycopg://" + v[len(prefix) :]
        return v

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if settings.is_production and settings.secret_key.startswith("dev-only"):
        raise RuntimeError("MESA_SECRET_KEY must be set in production")
    return settings
