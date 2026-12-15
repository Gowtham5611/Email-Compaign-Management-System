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


def test_register_duplicate_email_returns_400():
    email = f"dup_{uuid.uuid4().hex[:8]}@example.com"
    first = client.post("/api/auth/register", json={"name": "First", "email": email, "password": "password123"})
    assert first.status_code == 201

    second = client.post("/api/auth/register", json={"name": "Second", "email": email, "password": "password123"})
    assert second.status_code == 400
    assert "already registered" in second.json()["detail"].lower()


def test_register_and_login_validation_returns_422():
    bad_register = client.post(
        "/api/auth/register",
        json={"name": "A", "email": "not-an-email", "password": "123"},
    )
    assert bad_register.status_code == 422
    fields = {err["loc"][-1] for err in bad_register.json()["detail"]}
    assert {"name", "email", "password"}.issubset(fields)

    bad_login = client.post(
        "/api/auth/login",
        json={"email": "not-an-email", "password": "secret"},
    )
    assert bad_login.status_code == 422
    login_fields = {err["loc"][-1] for err in bad_login.json()["detail"]}
    assert "email" in login_fields


def test_two_clients_not_rate_limited_together(monkeypatch):
    monkeypatch.setattr(settings, "AUTH_RATE_LIMIT_MAX_ATTEMPTS", 2)
    monkeypatch.setattr(settings, "AUTH_RATE_LIMIT_WINDOW_SECONDS", 60)

    client_a = {"X-Forwarded-For": "203.0.113.10, 10.0.0.1"}
    client_b = {"X-Forwarded-For": "203.0.113.20, 10.0.0.1"}

    # Register rate limiting: exhaust Client A, ensure Client B still succeeds
    for idx in range(2):
        res = client.post(
            "/api/auth/register",
            headers=client_a,
            json={"name": "User A", "email": f"ca_{idx}_{uuid.uuid4().hex[:6]}@example.com", "password": "password123"},
        )
        assert res.status_code == 201

    blocked_a = client.post(
        "/api/auth/register",
        headers=client_a,
        json={"name": "User A3", "email": f"ca3_{uuid.uuid4().hex[:6]}@example.com", "password": "password123"},
    )
    assert blocked_a.status_code == 429
    assert "Retry-After" in blocked_a.headers

    ok_b = client.post(
        "/api/auth/register",
        headers=client_b,
        json={"name": "User B", "email": f"cb_{uuid.uuid4().hex[:6]}@example.com", "password": "password123"},
    )
    assert ok_b.status_code == 201

    # Login rate limiting on same email: exhaust Client A, ensure Client B can still attempt login
    shared_email = ok_b.json()["user"]["email"]
    for _ in range(2):
        assert client.post("/api/auth/login", headers=client_a, json={"email": shared_email, "password": "wrong"}).status_code == 401

    assert client.post("/api/auth/login", headers=client_a, json={"email": shared_email, "password": "wrong"}).status_code == 429
    ok_login_b = client.post("/api/auth/login", headers=client_b, json={"email": shared_email, "password": "password123"})
    assert ok_login_b.status_code == 200


def test_auth_500_includes_request_id(monkeypatch):
    from sqlalchemy.exc import OperationalError
    from sqlalchemy.orm import Session

    def fail_commit(self):
        raise OperationalError("stmt", {}, Exception("simulated database failure"))

    monkeypatch.setattr(Session, "commit", fail_commit)

    # First check rate limit attempt insert failure -> unhandled or handled 500 with X-Request-ID
    res_reg = client.post(
        "/api/auth/register",
        json={"name": "Server Err", "email": f"err_{uuid.uuid4().hex[:6]}@example.com", "password": "password123"},
    )
    assert res_reg.status_code == 500
    assert "X-Request-ID" in res_reg.headers
    assert res_reg.json().get("request_id") == res_reg.headers["X-Request-ID"]

    res_login = client.post(
        "/api/auth/login",
        json={"email": f"err_{uuid.uuid4().hex[:6]}@example.com", "password": "password123"},
    )
    assert res_login.status_code == 500
    assert "X-Request-ID" in res_login.headers
    assert res_login.json().get("request_id") == res_login.headers["X-Request-ID"]

    # Also verify unhandled non-SQLAlchemy errors go through global_exception_handler with request_id
    monkeypatch.undo()
    existing_email = f"unhandled_{uuid.uuid4().hex[:6]}@example.com"
    created = client.post("/api/auth/register", json={"name": "Unh", "email": existing_email, "password": "password123"})
    assert created.status_code == 201

    def fail_unexpected(*args, **kwargs):
        raise RuntimeError("unexpected failure with secret postgresql://u:p@h/db")

    monkeypatch.setattr("app.api.routes.auth.verify_password", fail_unexpected)
    safe_client = TestClient(app, raise_server_exceptions=False)
    unhandled = safe_client.post("/api/auth/login", json={"email": existing_email, "password": "password123"})
    assert unhandled.status_code == 500
    assert "X-Request-ID" in unhandled.headers
    assert unhandled.json().get("request_id") == unhandled.headers["X-Request-ID"]
    assert "u:p@h" not in unhandled.text


def test_cors_allows_preview_origin_without_wildcard():
    preview_origin = "https://email-compaign-management-system-abc123-demo.vercel.app"
    res = client.options(
        "/api/health",
        headers={
            "Origin": preview_origin,
            "Access-Control-Request-Method": "GET",
        },
    )
    assert res.status_code == 200
    assert res.headers.get("access-control-allow-origin") == preview_origin
    assert res.headers.get("access-control-allow-origin") != "*"

    untrusted = client.options(
        "/api/health",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert untrusted.headers.get("access-control-allow-origin") is None
