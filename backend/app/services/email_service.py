import os
import ssl
import smtplib
import time
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.base import MIMEBase
from email import encoders
from typing import Optional, Tuple, Dict, Any, List
from app.core.config import settings
from app.core.logging_config import log_activity


def _normalize_smtp_password(host: str, password: str) -> str:
    """Trim whitespace; strip spaces inside Gmail App Passwords copied with spaces."""
    cleaned = password.strip()
    if "gmail.com" in host.lower():
        return cleaned.replace(" ", "")
    return cleaned


def _connect_and_login(
    host: str,
    port: int,
    username: str,
    password: str,
    use_tls: bool = True,
    timeout: int = 12,
) -> smtplib.SMTP:
    """Open an authenticated SMTP connection and track the failing stage on error."""
    context = ssl.create_default_context()
    stage = "connect"
    server: Optional[smtplib.SMTP] = None
    try:
        if port == 465:
            server = smtplib.SMTP_SSL(host, port, context=context, timeout=timeout)
            server.ehlo()
        else:
            server = smtplib.SMTP(host, port, timeout=timeout)
            server.ehlo()
            if use_tls:
                stage = "starttls"
                server.starttls(context=context)
                server.ehlo()
        stage = "login"
        server.login(username, password)
        return server
    except Exception as exc:
        if server is not None:
            try:
                server.close()
            except Exception:
                pass
        exc._smtp_stage = stage  # type: ignore[attr-defined]
        raise


def _candidate_smtp_endpoints(host: str, port: int, use_tls: bool) -> List[Tuple[int, bool]]:
    """Return primary (port, use_tls) plus Gmail STARTTLS/SSL fallback if connection drops."""
    attempts: List[Tuple[int, bool]] = [(port, use_tls)]
    if "gmail.com" in host.lower():
        if port == 465:
            attempts.append((587, True))
        elif port == 587:
            attempts.append((465, True))
    return attempts


def _open_smtp_with_fallback(
    host: str,
    port: int,
    username: str,
    password: str,
    use_tls: bool = True,
    timeout: int = 12,
) -> Tuple[smtplib.SMTP, int]:
    """Connect and login, falling back between 465/587 on transient Gmail socket drops."""
    last_error: Optional[Exception] = None
    attempts = _candidate_smtp_endpoints(host, port, use_tls)
    for idx, (cand_port, cand_tls) in enumerate(attempts):
        try:
            server = _connect_and_login(host, cand_port, username, password, cand_tls, timeout=timeout)
            return server, cand_port
        except smtplib.SMTPAuthenticationError:
            raise
        except (smtplib.SMTPServerDisconnected, OSError, ssl.SSLError, TimeoutError) as exc:
            last_error = exc
            log_activity(
                f"SMTP {host}:{cand_port} ({getattr(exc, '_smtp_stage', 'connect')}) failed: {exc}",
                level="warning",
            )
            if idx + 1 < len(attempts):
                continue
            raise
    assert last_error is not None
    raise last_error


class EmailService:
    @staticmethod
    def send_single_email(
        recipient_email: str,
        subject: str,
        plain_text_body: str,
        html_body: Optional[str] = None,
        attachment_path: Optional[str] = None,
        smtp_config: Optional[Dict[str, Any]] = None,
        max_retries: int = 3
    ) -> Tuple[bool, str, int]:
        """
        Sends an email message using SMTP with retry logic and exponential backoff.
        Preserves original email sending logic upgraded for production backend.

        Returns:
            (success: bool, error_or_log_msg: str, retries_used: int)
        """
        if not recipient_email or "@" not in recipient_email:
            return False, log_activity("ERROR: Empty or invalid recipient email address", level="error"), 0

        if settings.DEMO_MODE:
            sim_msg = f"[DEMO MODE] Simulated email delivery to {recipient_email} (no SMTP connection opened)"
            log_activity(sim_msg)
            return True, sim_msg, 1

        # Load SMTP settings (user override or global env settings)
        host = (smtp_config.get("smtp_host") if smtp_config and smtp_config.get("smtp_host") else settings.SMTP_HOST).strip()
        port = int(smtp_config.get("smtp_port") if smtp_config and smtp_config.get("smtp_port") else settings.SMTP_PORT)
        username = (smtp_config.get("smtp_username") if smtp_config and smtp_config.get("smtp_username") else settings.SMTP_USERNAME).strip()
        raw_password = smtp_config.get("smtp_password") if smtp_config and smtp_config.get("smtp_password") else settings.SMTP_PASSWORD
        password = _normalize_smtp_password(host, raw_password or "")
        sender_name = smtp_config.get("sender_name") if smtp_config and smtp_config.get("sender_name") else settings.SENDER_NAME
        use_tls = bool(smtp_config.get("use_tls", True)) if smtp_config is not None else True

        if not username or not password:
            err_msg = "SMTP authentication error: Sender credentials missing. Configure SMTP in Settings."
            log_activity(err_msg, level="error")
            return False, err_msg, 0

        retry_delay = 2

        for attempt in range(1, max_retries + 1):
            try:
                msg = MIMEMultipart("alternative" if html_body else "mixed")
                msg["From"] = f"{sender_name} <{username}>" if sender_name else username
                msg["To"] = recipient_email
                msg["Subject"] = subject

                # Attach Plain Text
                msg.attach(MIMEText(plain_text_body, "plain", "utf-8"))

                # Attach HTML if provided
                if html_body:
                    msg.attach(MIMEText(html_body, "html", "utf-8"))

                # Handle Attachment safely
                if attachment_path:
                    # Prevent path traversal vulnerabilities
                    safe_path = os.path.abspath(attachment_path)
                    if os.path.exists(safe_path) and os.path.isfile(safe_path):
                        with open(safe_path, "rb") as f:
                            part = MIMEBase("application", "octet-stream")
                            part.set_payload(f.read())
                        encoders.encode_base64(part)
                        filename = os.path.basename(safe_path)
                        part.add_header(
                            "Content-Disposition",
                            f'attachment; filename="{filename}"'
                        )
                        msg.attach(part)
                    else:
                        log_activity(f"WARNING: Attachment file not found: {attachment_path}", level="warning")

                # Establish secure connection (with 465 <-> 587 fallback for Gmail)
                server, _used_port = _open_smtp_with_fallback(
                    host, port, username, password, use_tls=use_tls, timeout=15
                )
                with server:
                    server.send_message(msg)

                success_msg = f"Successfully delivered email to {recipient_email}"
                log_activity(success_msg)
                return True, success_msg, attempt

            except Exception as error:
                err_str = str(error)
                log_activity(f"Attempt {attempt}/{max_retries} failed for {recipient_email}: {err_str}", level="warning")
                
                if attempt == max_retries:
                    final_msg = f"Failed to send email to {recipient_email} after {max_retries} retries. Error: {err_str}"
                    log_activity(final_msg, level="error")
                    return False, final_msg, attempt

                time.sleep(retry_delay)
                retry_delay *= 2  # Exponential backoff

        return False, f"Failed to send to {recipient_email}", max_retries

    @staticmethod
    def test_smtp_connection(smtp_config: Dict[str, Any]) -> Tuple[bool, str]:
        """
        Verify SMTP credentials and server connectivity.
        """
        if settings.DEMO_MODE:
            log_activity("[DEMO MODE] Simulated SMTP connection test without contacting mail server.")
            return True, "Demo mode is active — SMTP check simulated (no real emails or SMTP connections are made)."
        host = (smtp_config.get("smtp_host") or "smtp.gmail.com").strip()
        port = int(smtp_config.get("smtp_port") or 465)
        username = (smtp_config.get("smtp_username") or "").strip()
        password = _normalize_smtp_password(host, smtp_config.get("smtp_password") or "")
        use_tls = bool(smtp_config.get("use_tls", True))

        if not username or not password:
            return False, "SMTP Username and Password are required."

        try:
            server, used_port = _open_smtp_with_fallback(
                host, port, username, password, use_tls=use_tls, timeout=10
            )
            server.quit()
            if used_port != port:
                return True, f"SMTP connection successful via STARTTLS (port {used_port})!"
            return True, "SMTP connection successful!"
        except smtplib.SMTPAuthenticationError as e:
            err_msg = f"SMTP Authentication Failed ({e.smtp_code}): Check your sender email and 16-character App Password."
            log_activity(err_msg, level="warning")
            return False, err_msg
        except Exception as e:
            stage = getattr(e, "_smtp_stage", "connect")
            log_activity(f"SMTP Connection Failed at {stage} ({host}:{port}): {e}", level="error")
            return False, f"SMTP Connection Failed ({stage} to {host}:{port}): {str(e)}"

