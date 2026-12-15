import smtplib
from unittest.mock import MagicMock

from app.services.email_service import EmailService


def test_smtp_465_disconnect_falls_back_to_587(monkeypatch):
    """Port 465 socket disconnect should automatically fall back to port 587 STARTTLS."""
    calls = []
    fake_tls_server = MagicMock()
    fake_tls_server.__enter__.return_value = fake_tls_server

    def fake_smtp_ssl(host, port, context=None, timeout=None):
        calls.append(("ssl", host, port))
        raise smtplib.SMTPServerDisconnected("Connection unexpectedly closed")

    def fake_smtp(host, port, timeout=None):
        calls.append(("starttls", host, port))
        return fake_tls_server

    monkeypatch.setattr(smtplib, "SMTP_SSL", fake_smtp_ssl)
    monkeypatch.setattr(smtplib, "SMTP", fake_smtp)

    ok, msg = EmailService.test_smtp_connection(
        {
            "smtp_host": "smtp.gmail.com",
            "smtp_port": 465,
            "smtp_username": "sender@gmail.com",
            "smtp_password": "abcd efgh ijkl mnop",
            "use_tls": True,
        }
    )

    assert ok is True
    assert "587" in msg
    assert calls == [("ssl", "smtp.gmail.com", 465), ("starttls", "smtp.gmail.com", 587)]
    fake_tls_server.starttls.assert_called_once()
    fake_tls_server.login.assert_called_once_with("sender@gmail.com", "abcdefghijklmnop")
    fake_tls_server.quit.assert_called_once()


def test_smtp_auth_error_does_not_fallback(monkeypatch):
    """Authentication failures should fail fast without retrying alternate ports."""
    calls = []
    fake_ssl_server = MagicMock()
    fake_ssl_server.login.side_effect = smtplib.SMTPAuthenticationError(535, b"Bad credentials")

    def fake_smtp_ssl(host, port, context=None, timeout=None):
        calls.append((host, port))
        return fake_ssl_server

    def unexpected_smtp(*args, **kwargs):
        raise AssertionError("Should not fall back to port 587 on auth error")

    monkeypatch.setattr(smtplib, "SMTP_SSL", fake_smtp_ssl)
    monkeypatch.setattr(smtplib, "SMTP", unexpected_smtp)

    ok, msg = EmailService.test_smtp_connection(
        {
            "smtp_host": "smtp.gmail.com",
            "smtp_port": 465,
            "smtp_username": "sender@gmail.com",
            "smtp_password": "wrong",
            "use_tls": True,
        }
    )

    assert ok is False
    assert "535" in msg
    assert calls == [("smtp.gmail.com", 465)]
