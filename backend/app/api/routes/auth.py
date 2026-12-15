from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.core.config import settings
from app.core.logging_config import log_activity
from app.core.rate_limit import auth_rate_limiter, get_client_ip
from app.core.security import create_access_token, get_password_hash, verify_password
from app.database.database import get_db, sanitize_db_error
from app.database.models.models import User
from app.schemas.schemas import Token, UserCreate, UserLogin, UserResponse

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _request_id(request: Request) -> str:
    return getattr(request.state, "request_id", "unknown")


@router.post("/register", response_model=Token, status_code=status.HTTP_201_CREATED)
def register(user_in: UserCreate, request: Request, db: Session = Depends(get_db)):
    req_id = _request_id(request)
    if not settings.REGISTRATION_ENABLED:
        log_activity(f"[req:{req_id}] Registration rejected: registration disabled.", level="warning")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="New account registration is disabled.",
        )

    client_ip = get_client_ip(request)
    try:
        auth_rate_limiter.check(
            f"register:{client_ip}",
            settings.AUTH_RATE_LIMIT_MAX_ATTEMPTS,
            settings.AUTH_RATE_LIMIT_WINDOW_SECONDS,
            db=db,
        )
    except HTTPException:
        log_activity(f"[req:{req_id}] Registration rate limited for client.", level="warning")
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        log_activity(
            f"[req:{req_id}] Registration rate-limit DB error ({type(exc).__name__}): {sanitize_db_error(str(exc))}",
            level="error",
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Something went wrong on our side. Please try again.",
        )

    normalized_email = user_in.email.strip().lower()
    try:
        existing = db.query(User).filter(User.email == normalized_email).first()
    except SQLAlchemyError as exc:
        log_activity(
            f"[req:{req_id}] Registration lookup DB error ({type(exc).__name__}): {sanitize_db_error(str(exc))}",
            level="error",
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Something went wrong on our side. Please try again.",
        )
    if existing:
        log_activity(f"[req:{req_id}] Registration conflict: email already registered.", level="info")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email is already registered.",
        )

    user = User(
        name=user_in.name.strip(),
        email=normalized_email,
        password_hash=get_password_hash(user_in.password),
    )
    try:
        db.add(user)
        db.commit()
        db.refresh(user)
    except IntegrityError:
        db.rollback()
        log_activity(f"[req:{req_id}] Registration integrity conflict: email already registered.", level="info")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email is already registered.",
        )
    except SQLAlchemyError as exc:
        db.rollback()
        log_activity(
            f"[req:{req_id}] Registration database error ({type(exc).__name__}): {sanitize_db_error(str(exc))}",
            level="error",
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Something went wrong on our side. Please try again.",
        )

    token = create_access_token(user.id)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": UserResponse.model_validate(user),
    }


@router.post("/login", response_model=Token)
def login(user_in: UserLogin, request: Request, db: Session = Depends(get_db)):
    req_id = _request_id(request)
    client_ip = get_client_ip(request)
    normalized_email = user_in.email.strip().lower()

    try:
        auth_rate_limiter.check(
            f"login:{client_ip}:{normalized_email}",
            settings.AUTH_RATE_LIMIT_MAX_ATTEMPTS,
            settings.AUTH_RATE_LIMIT_WINDOW_SECONDS,
            db=db,
        )
    except HTTPException:
        log_activity(f"[req:{req_id}] Login rate limited for client.", level="warning")
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        log_activity(
            f"[req:{req_id}] Login rate-limit DB error ({type(exc).__name__}): {sanitize_db_error(str(exc))}",
            level="error",
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Something went wrong on our side. Please try again.",
        )

    try:
        user = db.query(User).filter(User.email == normalized_email).first()
    except SQLAlchemyError as exc:
        log_activity(
            f"[req:{req_id}] Login database error ({type(exc).__name__}): {sanitize_db_error(str(exc))}",
            level="error",
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Something went wrong on our side. Please try again.",
        )

    if not user or not verify_password(user_in.password, user.password_hash):
        log_activity(f"[req:{req_id}] Login failed: invalid credentials.", level="info")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    token = create_access_token(user.id)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": UserResponse.model_validate(user),
    }


@router.post("/logout")
def logout(current_user: User = Depends(get_current_user)):
    return {"message": "Successfully logged out"}


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user
