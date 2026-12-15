from datetime import datetime, timedelta, timezone
import threading
import time
from collections import defaultdict, deque
from typing import Deque, Dict, Optional

from fastapi import HTTPException, Request, status
from sqlalchemy.orm import Session

from app.database.database import SessionLocal
from app.database.models.models import AuthRateLimitAttempt


def _utcnow_naive() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class SlidingWindowRateLimiter:
    """Sliding-window rate limiter backed by SQLAlchemy (cross-instance safe) with in-memory fallback."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)

    def check(
        self,
        key: str,
        max_attempts: int,
        window_seconds: int,
        db: Optional[Session] = None,
    ) -> None:
        if max_attempts <= 0 or window_seconds <= 0:
            return

        if db is not None:
            self._check_database(db, key, max_attempts, window_seconds)
            return

        self._check_memory(key, max_attempts, window_seconds)

    def _check_database(self, db: Session, key: str, max_attempts: int, window_seconds: int) -> None:
        now = _utcnow_naive()
        cutoff = now - timedelta(seconds=window_seconds)

        db.query(AuthRateLimitAttempt).filter(
            AuthRateLimitAttempt.scope_key == key,
            AuthRateLimitAttempt.created_at <= cutoff,
        ).delete(synchronize_session=False)

        attempts = (
            db.query(AuthRateLimitAttempt)
            .filter(
                AuthRateLimitAttempt.scope_key == key,
                AuthRateLimitAttempt.created_at > cutoff,
            )
            .order_by(AuthRateLimitAttempt.created_at.asc())
            .all()
        )

        if len(attempts) >= max_attempts:
            oldest = attempts[0].created_at
            remaining = (oldest + timedelta(seconds=window_seconds) - now).total_seconds()
            retry_after = max(1, int(remaining) + 1)
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many attempts. Please wait a minute or try again in {retry_after} seconds.",
                headers={"Retry-After": str(retry_after)},
            )

        db.add(AuthRateLimitAttempt(scope_key=key, created_at=now))
        db.commit()

    def _check_memory(self, key: str, max_attempts: int, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= max_attempts:
                retry_after = max(1, int(bucket[0] + window_seconds - now) + 1)
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Too many attempts. Please wait a minute or try again in {retry_after} seconds.",
                    headers={"Retry-After": str(retry_after)},
                )
            bucket.append(now)

    def reset(self, db: Optional[Session] = None) -> None:
        with self._lock:
            self._hits.clear()
        if db is not None:
            db.query(AuthRateLimitAttempt).delete(synchronize_session=False)
            db.commit()
            return
        try:
            with SessionLocal() as session:
                session.query(AuthRateLimitAttempt).delete(synchronize_session=False)
                session.commit()
        except Exception:
            pass


def get_client_ip(request: Request) -> str:
    """Extract originating client IP behind reverse proxies (Vercel/Nginx) or direct connections."""
    for header in ("x-forwarded-for", "x-vercel-forwarded-for"):
        forwarded = request.headers.get(header)
        if forwarded:
            first_hop = forwarded.split(",")[0].strip()
            if first_hop:
                return first_hop
    real_ip = request.headers.get("x-real-ip")
    if real_ip and real_ip.strip():
        return real_ip.strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


auth_rate_limiter = SlidingWindowRateLimiter()
