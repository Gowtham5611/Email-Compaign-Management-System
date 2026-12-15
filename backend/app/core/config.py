import os
import tempfile
from typing import List, Union
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    PROJECT_NAME: str = "Email Campaign Management System API"
    VERSION: str = "2.0.0"
    API_V1_STR: str = "/api"

    # Database
    DATABASE_URL: str = "sqlite:///./email_sender.db"

    # Redis / Celery
    REDIS_URL: str = "redis://localhost:6379/0"

    # JWT Security
    SECRET_KEY: str = "super-secret-key-change-in-production-32-bytes"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24 hours

    # SMTP Configuration Defaults
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 465
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SENDER_NAME: str = "Email Campaign Management System"

    # CORS
    CORS_ORIGINS: Union[str, List[str]] = "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173"

    # Files & Paths
    MAX_RETRIES: int = 3
    ATTACHMENT_MAX_SIZE_MB: int = 10
    UPLOAD_DIR: str = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", "uploads"))
    LOG_DIR: str = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", "logs"))

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )

    @model_validator(mode="before")
    @classmethod
    def _ignore_empty_env_values(cls, data: object) -> object:
        """Ignore blank env var overrides so typed defaults apply cleanly."""
        if isinstance(data, dict):
            return {
                k: v
                for k, v in data.items()
                if not (isinstance(v, str) and v.strip() == "")
            }
        return data

    def get_cors_origins(self) -> List[str]:
        if isinstance(self.CORS_ORIGINS, str):
            return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]
        return self.CORS_ORIGINS

def _resolve_writable_dir(configured_path: str, fallback_name: str) -> str:
    """Resolve a writable directory, falling back to OS temp dir on read-only filesystems."""
    is_vercel = bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))
    temp_fallback = os.path.join(tempfile.gettempdir(), fallback_name)
    candidate = temp_fallback if (is_vercel and not os.path.isabs(configured_path)) else configured_path
    try:
        os.makedirs(candidate, exist_ok=True)
        return candidate
    except OSError:
        os.makedirs(temp_fallback, exist_ok=True)
        return temp_fallback


settings = Settings()

# Ensure required directories exist (safe on read-only serverless filesystems)
settings.UPLOAD_DIR = _resolve_writable_dir(settings.UPLOAD_DIR, "uploads")
settings.LOG_DIR = _resolve_writable_dir(settings.LOG_DIR, "logs")
if (os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV")) and settings.DATABASE_URL == "sqlite:///./email_sender.db":
    settings.DATABASE_URL = f"sqlite:///{os.path.join(tempfile.gettempdir(), 'email_sender.db')}"

