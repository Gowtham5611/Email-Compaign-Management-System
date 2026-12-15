import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import uuid
from fastapi.testclient import TestClient
from app.main import app
from app.core.rate_limit import auth_rate_limiter
from app.services.csv_service import CSVService

client = TestClient(app)


def test_csv_parsing_and_validation():
    csv_content = (
        "name,email,subject,company,position\n"
        "Alice,alice@example.com,Welcome,Acme,Engineer\n"
        "Bob,invalid-email-format,Reminder,Beta,Manager\n"
        "Charlie,alice@example.com,Duplicate,Acme,Engineer\n"
        "David,david@domain.org,Invoice,Gamma,Analyst\n"
    ).encode("utf-8")

    result = CSVService.parse_and_validate_csv(csv_content)

    assert result["total_rows"] == 4
    assert result["valid_count"] == 2
    assert result["invalid_count"] == 2
    assert result["duplicate_count"] == 1

    valid_emails = [r["email"] for r in result["valid_rows"]]
    assert "alice@example.com" in valid_emails
    assert "david@domain.org" in valid_emails

    reasons = [inv["reason"] for inv in result["invalid_rows"]]
    assert any("Invalid email format" in r for r in reasons)
    assert any("Duplicate email in CSV" in r for r in reasons)


def test_csv_upload_and_import_api():
    auth_rate_limiter.reset()
    email = f"csvuser_{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post("/api/auth/register", json={"name": "CSV User", "email": email, "password": "password123"})
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    csv_bytes = (
        f"name,email,company\n"
        f"Ava,ava_{uuid.uuid4().hex[:6]}@example.com,Northstar\n"
        f"Bad,not-an-email,Northstar\n"
    ).encode("utf-8")

    up = client.post(
        "/api/recipients/upload",
        headers=headers,
        files={"file": ("contacts.csv", csv_bytes, "text/csv")},
    )
    assert up.status_code == 200
    body = up.json()
    assert body["valid_count"] == 1
    assert body["invalid_count"] == 1

    imp = client.post(
        "/api/recipients/import",
        headers=headers,
        json={"valid_rows": body["valid_rows"], "group_name": "Launch Cohort"},
    )
    assert imp.status_code == 200
    assert imp.json()["imported_count"] == 1
    assert imp.json()["group_id"] is not None
