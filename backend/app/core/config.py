from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Chakra AI Interview Platform"
    environment: str = "development"
    host: str = "127.0.0.1"
    port: int = 8000

    # Database: SQLite out-of-the-box locally; override with postgresql+asyncpg://... in production
    database_url: str = f"sqlite+aiosqlite:///{(ROOT_DIR / 'backend' / 'interview_ai.db').as_posix()}"
    redis_url: str | None = None

    # Security
    jwt_secret: str = "chakra-dev-secret-change-in-production"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24

    # AI Providers (kept strictly server-side)
    openai_api_key: str | None = None
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-2.5-flash"

    # Paths
    frontend_dist_dir: Path = ROOT_DIR / "frontend" / "dist"
    uploads_dir: Path = ROOT_DIR / "backend" / "uploads"


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.uploads_dir.mkdir(parents=True, exist_ok=True)
    return settings
