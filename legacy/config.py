# -----------------------------
# Configuration File (Legacy)
# -----------------------------
import os

SENDER_EMAIL = os.getenv("SMTP_USERNAME") or os.getenv("SENDER_EMAIL", "")
APP_PASSWORD = os.getenv("SMTP_PASSWORD") or os.getenv("APP_PASSWORD", "")
SMTP_SERVER = os.getenv("SMTP_HOST") or os.getenv("SMTP_SERVER", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "465"))
