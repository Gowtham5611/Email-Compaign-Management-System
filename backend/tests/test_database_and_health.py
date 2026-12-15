import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.database.database import (
    Base,
    engine,
    normalize_database_url,
    sanitize_db_error,
)
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def _ensure_tables():
    Base.metadata.create_all(bind=engine)
    yield


def test_normalize_database_url_prefixes_and_options():
    raw_postgres = (
        "postgres://synthetic_user:synthetic_pass@ep-example.eu-west-2.aws.neon.tech/"
        "email_campaign?sslmode=require&channel_binding=require"
    )
    normalized = normalize_database_url(raw_postgres)
    assert normalized.startswith("postgresql://")
    assert "sslmode=require" in normalized
    assert "channel_binding=require" in normalized

    stripped = normalize_database_url(raw_postgres, strip_channel_binding=True)
    assert stripped.startswith("postgresql://")
    assert "sslmode=require" in stripped
    assert "channel_binding" not in stripped

    already_postgresql = "postgresql://synthetic_user:synthetic_pass@db.example.com/email_campaign?sslmode=require"
    assert normalize_database_url(already_postgresql) == already_postgresql
    assert normalize_database_url("sqlite:///./local.db") == "sqlite:///./local.db"


def test_sanitize_db_error_redacts_urls_and_credentials():
    raw_msg = "failed connecting to postgresql://synthetic_user:synthetic_secret@db.example.com/email_campaign?sslmode=require"
    sanitized = sanitize_db_error(raw_msg)
    assert "synthetic_secret" not in sanitized
    assert "synthetic_user" not in sanitized
    assert "postgresql://***" in sanitized


def test_startup_errors_clear_and_secret_free(monkeypatch):
    fernet_key = Fernet.generate_key().decode("ascii")

    short_secret_val = "tiny-secret"
    short_secret_cfg = Settings(
        ENVIRONMENT="production",
        SECRET_KEY=short_secret_val,
        SMTP_ENCRYPTION_KEY=fernet_key,
        DATABASE_URL="postgresql://user:pass@db.example.com/email_campaign?sslmode=require",
    )
    with pytest.raises(RuntimeError) as exc_short:
        short_secret_cfg.validate_runtime_settings()
    assert "SECRET_KEY too short" in str(exc_short.value)
    assert short_secret_val not in str(exc_short.value)

    monkeypatch.delenv("DATABASE_URL", raising=False)
    missing_db_cfg = Settings(
        ENVIRONMENT="production",
        SECRET_KEY="a-very-strong-random-production-secret-key-64-chars-long-1234",
        SMTP_ENCRYPTION_KEY=fernet_key,
        DATABASE_URL="sqlite:///./email_sender.db",
    )
    with pytest.raises(RuntimeError) as exc_db:
        missing_db_cfg.validate_runtime_settings()
    assert "DATABASE_URL missing" in str(exc_db.value)


def test_health_endpoint_details_and_unreachable_state(monkeypatch):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["database"] == "healthy"
    assert body["database_backend"] in {"sqlite", "postgresql"}
    assert body["tables_exist"] is True
    assert "demo_mode" in body
    assert "environment" in body
    assert "registration_enabled" in body
    assert "database_url" not in body

    from app import main as main_module

    def fake_connect(*args, **kwargs):
        raise RuntimeError("postgresql://secretuser:secretpass@host/db connection refused")

    monkeypatch.setattr(main_module.engine, "connect", fake_connect)
    degraded = client.get("/api/health")
    assert degraded.status_code == 200
    degraded_body = degraded.json()
    assert degraded_body["database"] == "unreachable"
    assert degraded_body["tables_exist"] is False
    assert "secretpass" not in degraded.text
