import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import uuid
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.core.config import settings
from app.core.rate_limit import auth_rate_limiter
from app.database.database import Base, engine

client = TestClient(app)


@pytest.fixture(autouse=True)
def setup_db():
    Base.metadata.create_all(bind=engine)
    auth_rate_limiter.reset()
    yield
    auth_rate_limiter.reset()


def test_register_and_login():
    email = f"testuser_{uuid.uuid4().hex[:8]}@example.com"
    password = "secretpassword123"

    # Register
    res = client.post("/api/auth/register", json={
        "name": "Test User",
        "email": email,
        "password": password
    })
    assert res.status_code == 201
    assert res.json()["user"]["email"] == email

    # Login
    res = client.post("/api/auth/login", json={
        "email": email,
        "password": password
    })
    assert res.status_code == 200
    data = res.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"

    # Wrong password
    bad = client.post("/api/auth/login", json={"email": email, "password": "wrongpassword"})
    assert bad.status_code == 401

    # Me protected endpoint
    token = data["access_token"]
    res_me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert res_me.status_code == 200
    assert res_me.json()["email"] == email


def test_registration_disabled_blocks_signup(monkeypatch):
    monkeypatch.setattr(settings, "REGISTRATION_ENABLED", False)
    res = client.post("/api/auth/register", json={
        "name": "Blocked User",
        "email": f"blocked_{uuid.uuid4().hex[:8]}@example.com",
        "password": "secretpassword123"
    })
    assert res.status_code == 403
    assert "disabled" in res.json()["detail"].lower()


def test_login_rate_limiting(monkeypatch):
    monkeypatch.setattr(settings, "AUTH_RATE_LIMIT_MAX_ATTEMPTS", 2)
    monkeypatch.setattr(settings, "AUTH_RATE_LIMIT_WINDOW_SECONDS", 60)
    email = f"ratelimit_{uuid.uuid4().hex[:8]}@example.com"

    for _ in range(2):
        r = client.post("/api/auth/login", json={"email": email, "password": "wrong"})
        assert r.status_code == 401

    blocked = client.post("/api/auth/login", json={"email": email, "password": "wrong"})
    assert blocked.status_code == 429
    assert "Retry-After" in blocked.headers
