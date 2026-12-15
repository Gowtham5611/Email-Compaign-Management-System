import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import smtplib
import uuid
import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from app.main import app
from app.core.config import Settings, settings
from app.core.rate_limit import auth_rate_limiter
from app.core.security import (
    decrypt_smtp_password,
    encrypt_smtp_password,
    is_smtp_password_encrypted,
    migrate_plaintext_smtp_passwords,
)
from app.database.database import Base, SessionLocal, engine
from app.database.models.models import (
    Campaign,
    CampaignRecipient,
    CampaignStatus,
    RecipientStatus,
    SMTPSetting,
    User,
)
from app.services.email_service import EmailService
from app.workers.email_worker import recover_interrupted_campaigns

client = TestClient(app)


@pytest.fixture(autouse=True)
def setup_db():
    Base.metadata.create_all(bind=engine)
    auth_rate_limiter.reset()
    yield
    auth_rate_limiter.reset()


def _create_user_headers():
    email = f"sec_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post("/api/auth/register", json={"name": "Sec User", "email": email, "password": "password123"})
    assert res.status_code == 201
    data = res.json()
    return data["user"]["id"], {"Authorization": f"Bearer {data['access_token']}"}


def test_smtp_password_encryption_and_api_masking(monkeypatch):
    key = Fernet.generate_key().decode("ascii")
    monkeypatch.setattr(settings, "SMTP_ENCRYPTION_KEY", key)
    user_id, headers = _create_user_headers()

    save_res = client.post(
        "/api/settings",
        headers=headers,
        json={
            "smtp_host": "smtp.gmail.com",
            "smtp_port": 465,
            "smtp_username": "sender@example.com",
            "smtp_password": "my-secret-app-password",
            "sender_name": "Test Sender",
            "use_tls": True,
        },
    )
    assert save_res.status_code == 200
    payload = save_res.json()
    assert payload["is_password_set"] is True
    assert "smtp_password" not in payload

    get_res = client.get("/api/settings", headers=headers)
    assert get_res.status_code == 200
    assert "smtp_password" not in get_res.json()

    with SessionLocal() as db:
        row = db.query(SMTPSetting).filter(SMTPSetting.user_id == user_id).first()
        assert row is not None
        assert is_smtp_password_encrypted(row.smtp_password)
        assert "my-secret-app-password" not in row.smtp_password
        assert decrypt_smtp_password(row.smtp_password) == "my-secret-app-password"


def test_plaintext_smtp_password_migration(monkeypatch):
    key = Fernet.generate_key().decode("ascii")
    monkeypatch.setattr(settings, "SMTP_ENCRYPTION_KEY", key)
    user_id, _ = _create_user_headers()

    with SessionLocal() as db:
        row = SMTPSetting(
            user_id=user_id,
            smtp_host="smtp.gmail.com",
            smtp_port=465,
            smtp_username="legacy@example.com",
            smtp_password="legacy-plaintext-password",
            use_tls=1,
        )
        db.add(row)
        db.commit()

        migrated = migrate_plaintext_smtp_passwords(db)
        assert migrated >= 1

        db.refresh(row)
        assert is_smtp_password_encrypted(row.smtp_password)
        assert decrypt_smtp_password(row.smtp_password) == "legacy-plaintext-password"
        # Idempotent second run
        assert migrate_plaintext_smtp_passwords(db) == 0


def test_production_rejects_default_secret_or_sqlite():
    fernet_key = Fernet.generate_key().decode("ascii")

    weak_secret = Settings(
        ENVIRONMENT="production",
        SECRET_KEY="super-secret-key-change-in-production-32-bytes",
        SMTP_ENCRYPTION_KEY=fernet_key,
        DATABASE_URL="postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require",
    )
    with pytest.raises(RuntimeError, match="SECRET_KEY"):
        weak_secret.validate_runtime_settings()

    sqlite_prod = Settings(
        ENVIRONMENT="production",
        SECRET_KEY="a-very-strong-random-production-secret-key-64-chars-long-1234",
        SMTP_ENCRYPTION_KEY=fernet_key,
        DATABASE_URL="sqlite:////tmp/email_sender.db",
    )
    with pytest.raises(RuntimeError, match="PostgreSQL"):
        sqlite_prod.validate_runtime_settings()

    valid_prod = Settings(
        ENVIRONMENT="production",
        SECRET_KEY="a-very-strong-random-production-secret-key-64-chars-long-1234",
        SMTP_ENCRYPTION_KEY=fernet_key,
        DATABASE_URL="postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require",
    )
    valid_prod.validate_runtime_settings()


def test_demo_mode_never_connects_smtp_and_completes_campaign(monkeypatch):
    monkeypatch.setattr(settings, "DEMO_MODE", True)

    def forbid_smtp(*args, **kwargs):
        raise AssertionError("SMTP must never be called in DEMO_MODE")

    monkeypatch.setattr(smtplib, "SMTP", forbid_smtp)
    monkeypatch.setattr(smtplib, "SMTP_SSL", forbid_smtp)

    ok, msg = EmailService.test_smtp_connection({"smtp_host": "smtp.gmail.com", "smtp_port": 465})
    assert ok is True
    assert "demo mode" in msg.lower()

    _uid, headers = _create_user_headers()
    tpl = client.post(
        "/api/templates",
        headers=headers,
        json={"name": "Demo Welcome", "subject": "Hi {name}", "body": "Welcome {name}!"},
    )
    assert tpl.status_code == 201

    rec = client.post(
        "/api/recipients",
        headers=headers,
        json={"name": "Sam", "email": f"sam_{uuid.uuid4().hex[:6]}@example.com"},
    )
    assert rec.status_code == 201

    camp = client.post(
        "/api/campaigns",
        headers=headers,
        data={
            "name": "Demo Launch",
            "template_id": str(tpl.json()["id"]),
            "recipient_ids": f"[{rec.json()['id']}]",
        },
    )
    assert camp.status_code == 201
    camp_id = camp.json()["id"]

    monkeypatch.setenv("VERCEL", "1")
    send_res = client.post(f"/api/campaigns/{camp_id}/send", headers=headers)
    assert send_res.status_code == 200
    assert send_res.json()["status"] == "COMPLETED"
    assert send_res.json()["successful_count"] == 1

    prog = client.get(f"/api/campaigns/{camp_id}/progress", headers=headers)
    assert prog.status_code == 200
    assert prog.json()["sent"] == 1
    assert prog.json()["percentage"] == 100.0


def test_recover_interrupted_campaigns():
    user_id, _ = _create_user_headers()
    with SessionLocal() as db:
        campaign = Campaign(
            user_id=user_id,
            name="Interrupted Campaign",
            status=CampaignStatus.SENDING,
            total_recipients=2,
        )
        db.add(campaign)
        db.commit()
        db.refresh(campaign)

        db.add(
            CampaignRecipient(
                campaign_id=campaign.id,
                recipient_email="done@example.com",
                recipient_name="Done User",
                status=RecipientStatus.SENT,
            )
        )
        db.add(
            CampaignRecipient(
                campaign_id=campaign.id,
                recipient_email="stuck@example.com",
                recipient_name="Stuck User",
                status=RecipientStatus.SENDING,
            )
        )
        db.commit()

        recovered = recover_interrupted_campaigns(db, mark_all_in_flight=True)
        assert recovered >= 1

        db.refresh(campaign)
        assert campaign.status == CampaignStatus.PARTIALLY_COMPLETED
        assert campaign.successful_count == 1
        assert campaign.failed_count == 1
        stuck_row = (
            db.query(CampaignRecipient)
            .filter(CampaignRecipient.campaign_id == campaign.id, CampaignRecipient.recipient_email == "stuck@example.com")
            .first()
        )
        assert stuck_row.status == RecipientStatus.FAILED
        assert "server restart" in stuck_row.error_message.lower()
