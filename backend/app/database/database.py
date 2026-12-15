import logging
import re
import threading
import time
from typing import Optional
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import IntegrityError, OperationalError, ProgrammingError
from sqlalchemy.orm import declarative_base, sessionmaker

from app.core.config import settings

logger = logging.getLogger(__name__)

CORE_TABLES = ("users", "templates", "recipients", "campaigns", "campaign_recipients", "auth_rate_limit_attempts")


def sanitize_db_error(message: str) -> str:
    """Redact credentials or connection URLs before logging or raising errors."""
    redacted = re.sub(r"postgres(?:ql)?(?:\+[a-z0-9_]+)?://[^\s'\"]+", "postgresql://***", message or "")
    return redacted


def normalize_database_url(raw_url: str, *, strip_channel_binding: bool = False) -> str:
    """Normalize postgres/postgresql URLs and query parameters for SQLAlchemy + psycopg2."""
    cleaned = (raw_url or "").strip()
    if not cleaned:
        return cleaned

    if cleaned.startswith("postgres://"):
        cleaned = "postgresql://" + cleaned[len("postgres://") :]

    if not cleaned.startswith("postgresql"):
        return cleaned

    parts = urlsplit(cleaned)
    query_pairs = parse_qsl(parts.query, keep_blank_values=True)
    if strip_channel_binding:
        query_pairs = [(k, v) for k, v in query_pairs if k.lower() != "channel_binding"]

    normalized_query = urlencode(query_pairs)
    return urlunsplit((parts.scheme, parts.netloc, parts.path, normalized_query, parts.fragment))


def get_database_backend(raw_url: Optional[str] = None) -> str:
    """Return a safe backend label such as postgresql or sqlite without leaking host details."""
    url = normalize_database_url(raw_url if raw_url is not None else settings.DATABASE_URL)
    lowered = url.lower()
    if lowered.startswith("postgresql"):
        return "postgresql"
    if lowered.startswith("sqlite"):
        return "sqlite"
    return "other"


def _has_channel_binding(raw_url: str) -> bool:
    parts = urlsplit((raw_url or "").strip())
    return any(k.lower() == "channel_binding" for k, _ in parse_qsl(parts.query, keep_blank_values=True))


def _is_channel_binding_error(exc: Exception) -> bool:
    msg = str(exc).lower()
    return "channel_binding" in msg or "invalid connection option" in msg


def create_configured_engine(raw_url: str, *, strip_channel_binding: bool = False) -> Engine:
    """Build a SQLAlchemy engine with serverless-safe pool settings."""
    url = normalize_database_url(raw_url, strip_channel_binding=strip_channel_binding)
    connect_args = {}
    engine_kwargs = {"pool_pre_ping": True}

    if url.lower().startswith("sqlite"):
        connect_args["check_same_thread"] = False
    else:
        connect_args["connect_timeout"] = 10
        engine_kwargs.update(
            {
                "pool_size": 2,
                "max_overflow": 3,
                "pool_timeout": 15,
                "pool_recycle": 300,
            }
        )

    return create_engine(url, connect_args=connect_args, **engine_kwargs)


database_url = normalize_database_url(settings.DATABASE_URL)
engine = create_configured_engine(database_url)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

_init_lock = threading.Lock()
_db_initialized = False


def _create_tables_safely(target_engine: Engine) -> None:
    """Create schema tables once, ignoring benign concurrent creation races."""
    from app.database.models import models  # noqa: F401

    try:
        Base.metadata.create_all(bind=target_engine, checkfirst=True)
    except (IntegrityError, ProgrammingError) as exc:
        msg = str(exc).lower()
        if "already exists" in msg or "duplicate" in msg or "unique constraint" in msg:
            logger.info("Schema objects already exist from concurrent startup; continuing.")
        else:
            raise


def check_tables_exist(target_engine: Optional[Engine] = None) -> bool:
    """Return True when all expected core database tables exist."""
    active_engine = target_engine or engine
    table_names = set(inspect(active_engine).get_table_names())
    return all(table in table_names for table in CORE_TABLES)


def reset_initialization_state() -> None:
    """Reset per-instance init flag (intended for test isolation)."""
    global _db_initialized
    with _init_lock:
        _db_initialized = False


def ensure_database_initialized(*, max_attempts: int = 3, retry_delay: float = 1.0) -> None:
    """Connect (retrying for waking Neon), create tables safely, and run startup migrations once per instance."""
    global engine, _db_initialized
    if _db_initialized:
        return

    with _init_lock:
        if _db_initialized:
            return

        from app.core.security import migrate_plaintext_smtp_passwords
        from app.workers.email_worker import recover_interrupted_campaigns

        last_exc: Optional[Exception] = None
        stripped_fallback_tried = False

        for attempt in range(1, max_attempts + 1):
            try:
                with engine.connect() as conn:
                    conn.execute(text("SELECT 1"))

                _create_tables_safely(engine)

                db = SessionLocal()
                try:
                    migrated_count = migrate_plaintext_smtp_passwords(db)
                    if migrated_count:
                        logger.info("Encrypted %s legacy plaintext SMTP password(s).", migrated_count)
                    recovered_count = recover_interrupted_campaigns(db)
                    if recovered_count:
                        logger.warning("Recovered %s interrupted campaign(s) on startup.", recovered_count)
                finally:
                    db.close()

                _db_initialized = True
                return
            except (OperationalError, ValueError) as exc:
                if (
                    not stripped_fallback_tried
                    and _has_channel_binding(settings.DATABASE_URL)
                    and _is_channel_binding_error(exc)
                ):
                    stripped_fallback_tried = True
                    logger.warning(
                        "Database driver rejected channel_binding option; retrying without channel_binding."
                    )
                    engine.dispose()
                    engine = create_configured_engine(settings.DATABASE_URL, strip_channel_binding=True)
                    SessionLocal.configure(bind=engine)
                    continue

                last_exc = exc
                logger.warning(
                    "Database initialization attempt %s/%s failed (%s: %s).",
                    attempt,
                    max_attempts,
                    type(exc).__name__,
                    sanitize_db_error(str(exc)),
                )
                if attempt < max_attempts:
                    time.sleep(retry_delay * attempt)
            except Exception as exc:
                last_exc = exc
                logger.error(
                    "Database initialization failed (%s: %s).",
                    type(exc).__name__,
                    sanitize_db_error(str(exc)),
                )
                break

        raise RuntimeError(
            f"database unreachable ({type(last_exc).__name__ if last_exc else 'unknown error'})"
        ) from last_exc


def get_db():
    ensure_database_initialized()
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
