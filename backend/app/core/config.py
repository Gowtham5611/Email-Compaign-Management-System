import os
import tempfile
from typing import List, Union
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    PROJECT_NAME: str = "Email Campaign Management System API"
    VERSION: str = "2.0.0"
    API_V1_STR: str = "/api"
    ENVIRONMENT: str = "development"

    # Database
    DATABASE_URL: str = "sqlite:///./email_sender.db"

    # Redis / Celery
    REDIS_URL: str = "redis://localhost:6379/0"

    # JWT Security & Encryption
    SECRET_KEY: str = "super-secret-key-change-in-production-32-bytes"
    SMTP_ENCRYPTION_KEY: str = ""
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24 hours

    # Auth & Demo Controls
    REGISTRATION_ENABLED: bool = True
    AUTH_RATE_LIMIT_MAX_ATTEMPTS: int = 10
    AUTH_RATE_LIMIT_WINDOW_SECONDS: int = 60
    DEMO_MODE: bool = False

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

    @property
    def is_production(self) -> bool:
        return (
            self.ENVIRONMENT.strip().lower() == "production"
            or os.environ.get("VERCEL_ENV", "").strip().lower() == "production"
        )

    def validate_security_settings(self) -> None:
        """Refuse weak default secrets or missing encryption key in production."""
        if not self.is_production:
            return
        insecure_defaults = {
            "",
            "super-secret-key-change-in-production-32-bytes",
            "change-this-super-secret-key-in-production-32-chars-min",
            "secret",
            "changeme",
        }
        secret = (self.SECRET_KEY or "").strip()
        if not secret:
            raise RuntimeError(
                "SECRET_KEY missing: a strong SECRET_KEY (at least 32 characters) is required in production."
            )
        if secret in insecure_defaults:
            raise RuntimeError(
                "SECRET_KEY uses insecure default: set a unique SECRET_KEY (at least 32 characters) in production."
            )
        if len(secret) < 32:
            raise RuntimeError(
                "SECRET_KEY too short: SECRET_KEY must be at least 32 characters in production."
            )
        enc_key = (self.SMTP_ENCRYPTION_KEY or "").strip()
        if not enc_key:
            raise RuntimeError(
                "SMTP_ENCRYPTION_KEY missing: a Fernet encryption key environment variable is required in production."
            )
        from cryptography.fernet import Fernet

        try:
            Fernet(enc_key.encode("utf-8"))
        except Exception as exc:
            raise RuntimeError(
                "SMTP_ENCRYPTION_KEY invalid: must be a valid URL-safe base64-encoded 32-byte Fernet key."
            ) from exc

    def validate_database_settings(self) -> None:
        """Require a persistent non-SQLite database URL in production."""
        if not self.is_production:
            return
        db_url = (self.DATABASE_URL or "").strip()
        env_db_url = (os.environ.get("DATABASE_URL") or "").strip()
        if not db_url or (not env_db_url and db_url.lower().startswith("sqlite")):
            raise RuntimeError(
                "DATABASE_URL missing: a persistent PostgreSQL DATABASE_URL (for example Neon) is required in production."
            )
        if db_url.lower().startswith("sqlite"):
            raise RuntimeError(
                "DATABASE_URL uses SQLite: SQLite and /tmp databases are not allowed in production; "
                "set a persistent PostgreSQL DATABASE_URL."
            )

    def validate_runtime_settings(self) -> None:
        """Validate all required production security and database settings at startup."""
        self.validate_security_settings()
        self.validate_database_settings()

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
if (
    (os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))
    and not settings.is_production
    and settings.DATABASE_URL == "sqlite:///./email_sender.db"
):
    settings.DATABASE_URL = f"sqlite:///{os.path.join(tempfile.gettempdir(), 'email_sender.db')}"

