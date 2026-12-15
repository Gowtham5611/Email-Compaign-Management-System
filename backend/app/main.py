import time
import uuid

import redis
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.api.routes import api_router
from app.core.config import settings
from app.core.logging_config import log_activity
from app.database.database import (
    check_tables_exist,
    engine,
    ensure_database_initialized,
    get_database_backend,
    sanitize_db_error,
)

PREVIEW_CORS_ORIGIN_REGEX = r"^https://email-compaign-management-system(?:-[a-z0-9-]+)?\.vercel\.app$"

try:
    settings.validate_runtime_settings()
except Exception as exc:
    log_activity(f"Startup configuration error: {exc}", level="error")
    raise

try:
    ensure_database_initialized(max_attempts=3, retry_delay=0.5)
except Exception as exc:
    log_activity(
        f"Database initialization deferred at startup ({type(exc).__name__}): {sanitize_db_error(str(exc))}",
        level="warning",
    )

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    openapi_url="/api/openapi.json",
    docs_url="/docs",
    redoc_url="/redoc",
)

# Strict CORS: explicit origins + strict Vercel preview origin regex (never "*")
origins = settings.get_cors_origins()

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=PREVIEW_CORS_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_request_id_and_timing(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:8]
    request.state.request_id = request_id
    start_time = time.time()

    response = await call_next(request)

    process_time = time.time() - start_time
    response.headers["X-Process-Time"] = str(process_time)
    response.headers["X-Request-ID"] = request_id
    return response


@app.exception_handler(HTTPException)
async def http_exception_with_request_id(request: Request, exc: HTTPException):
    request_id = getattr(request.state, "request_id", uuid.uuid4().hex[:8])
    headers = dict(exc.headers or {})
    headers["X-Request-ID"] = request_id
    payload = {"detail": exc.detail}
    if exc.status_code >= 500:
        payload["request_id"] = request_id
    return JSONResponse(status_code=exc.status_code, content=payload, headers=headers)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    request_id = getattr(request.state, "request_id", uuid.uuid4().hex[:8])
    log_activity(
        f"[req:{request_id}] Unhandled {type(exc).__name__} on {request.method} {request.url.path}: "
        f"{sanitize_db_error(str(exc))}",
        level="error",
    )

    return JSONResponse(
        status_code=500,
        content={
            "detail": "Something went wrong on our side. Please try again.",
            "request_id": request_id,
        },
        headers={"X-Request-ID": request_id},
    )


app.include_router(api_router)


@app.get("/api/config", tags=["Health"])
def get_public_config():
    return {
        "demo_mode": settings.DEMO_MODE,
        "registration_enabled": settings.REGISTRATION_ENABLED,
        "environment": settings.ENVIRONMENT,
        "database_backend": get_database_backend(),
    }


@app.get("/health", tags=["Health"])
@app.get("/api/health", tags=["Health"])
def health_check():
    db_status = "healthy"
    tables_exist = False
    redis_status = "healthy"

    try:
        ensure_database_initialized(max_attempts=2, retry_delay=0.5)
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        tables_exist = check_tables_exist(engine)
    except Exception as exc:
        db_status = "unreachable"
        log_activity(
            f"Health check database unreachable ({type(exc).__name__}): {sanitize_db_error(str(exc))}",
            level="warning",
        )

    try:
        r = redis.Redis.from_url(
            settings.REDIS_URL,
            socket_connect_timeout=1,
            socket_timeout=1,
        )
        r.ping()
    except Exception:
        redis_status = "unavailable"

    return {
        "status": "online" if (db_status == "healthy" and tables_exist) else "degraded",
        "version": settings.VERSION,
        "database": db_status,
        "database_backend": get_database_backend(),
        "tables_exist": tables_exist,
        "redis_worker_queue": redis_status,
        "demo_mode": settings.DEMO_MODE,
        "registration_enabled": settings.REGISTRATION_ENABLED,
        "environment": settings.ENVIRONMENT,
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
    )
