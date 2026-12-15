import base64
import hashlib
import bcrypt
import jwt
from datetime import datetime, timedelta
from typing import Any, Union, Optional
from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy.orm import Session
from app.core.config import settings

SMTP_ENCRYPTED_PREFIX = "fernet:"

def get_password_hash(password: str) -> str:
    # Ensure password bytes are truncated to max 72 bytes as required by bcrypt
    pwd_bytes = password.encode('utf-8')[:72]
    salt = bcrypt.gensalt()
    hashed = bcrypt.hashpw(pwd_bytes, salt)
    return hashed.decode('utf-8')

def verify_password(plain_password: str, hashed_password: str) -> bool:
    pwd_bytes = plain_password.encode('utf-8')[:72]
    hash_bytes = hashed_password.encode('utf-8')
    return bcrypt.checkpw(pwd_bytes, hash_bytes)

def create_access_token(subject: Union[str, Any], expires_delta: Optional[timedelta] = None) -> str:
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    
    to_encode = {"exp": expire, "sub": str(subject)}
    encoded_jwt = jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    return encoded_jwt

def decode_access_token(token: str) -> Optional[dict]:
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        return payload
    except jwt.PyJWTError:
        return None


def _get_smtp_fernet() -> Fernet:
    """Return the Fernet cipher using SMTP_ENCRYPTION_KEY (or dev-derived key outside production)."""
    raw_key = (settings.SMTP_ENCRYPTION_KEY or "").strip()
    if raw_key:
        try:
            return Fernet(raw_key.encode("utf-8"))
        except Exception as exc:
            raise ValueError("Invalid SMTP_ENCRYPTION_KEY format.") from exc
    if settings.is_production:
        raise RuntimeError("SMTP_ENCRYPTION_KEY is required in production.")
    derived = base64.urlsafe_b64encode(hashlib.sha256(settings.SECRET_KEY.encode("utf-8")).digest())
    return Fernet(derived)


def is_smtp_password_encrypted(value: Optional[str]) -> bool:
    """Return True if stored SMTP password uses the Fernet ciphertext prefix."""
    return bool(value and value.startswith(SMTP_ENCRYPTED_PREFIX))


def encrypt_smtp_password(plaintext: Optional[str]) -> Optional[str]:
    """Encrypt an SMTP password with Fernet; preserve empty values and already-encrypted tokens."""
    if plaintext is None:
        return None
    if plaintext == "":
        return ""
    if is_smtp_password_encrypted(plaintext):
        return plaintext
    token = _get_smtp_fernet().encrypt(plaintext.encode("utf-8")).decode("ascii")
    return f"{SMTP_ENCRYPTED_PREFIX}{token}"


def decrypt_smtp_password(stored: Optional[str]) -> str:
    """Decrypt a stored Fernet SMTP password, or pass through un-migrated legacy plaintext."""
    if not stored:
        return ""
    if stored.startswith(SMTP_ENCRYPTED_PREFIX):
        token = stored[len(SMTP_ENCRYPTED_PREFIX):].encode("ascii")
        try:
            return _get_smtp_fernet().decrypt(token).decode("utf-8")
        except InvalidToken as exc:
            raise ValueError(
                "Unable to decrypt stored SMTP password. Re-save your SMTP password or check SMTP_ENCRYPTION_KEY."
            ) from exc
    return stored


def migrate_plaintext_smtp_passwords(db: Session) -> int:
    """Encrypt any existing plaintext SMTP passwords in the database in place."""
    from app.database.models.models import SMTPSetting

    rows = db.query(SMTPSetting).filter(SMTPSetting.smtp_password.isnot(None)).all()
    migrated = 0
    for row in rows:
        if row.smtp_password and not is_smtp_password_encrypted(row.smtp_password):
            row.smtp_password = encrypt_smtp_password(row.smtp_password)
            migrated += 1
    if migrated > 0:
        db.commit()
    return migrated

