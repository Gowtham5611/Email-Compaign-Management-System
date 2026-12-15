import time

import redis
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.config import settings
from app.core.logging_config import log_activity
from app.core.security import migrate_plaintext_smtp_passwords
from app.database.database import engine, Base, SessionLocal
from app.api.routes import api_router


settings.validate_security_settings()

# Create database tables if they do not already exist and migrate legacy plaintext SMTP secrets
try:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        migrated_count = migrate_plaintext_smtp_passwords(db)
        if migrated_count:
            log_activity(f"Encrypted {migrated_count} legacy plaintext SMTP password record(s).")
except Exception as exc:
    log_activity(f"Database initialization deferred or failed: {exc}", level="warning")


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    openapi_url="/api/openapi.json",
    docs_url="/docs",
    redoc_url="/redoc",
)


# CORS
origins = settings.get_cors_origins()

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins if origins else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Request timing middleware
@app.middleware("http")
async def add_process_time_and_log(request: Request, call_next):
    start_time = time.time()

    response = await call_next(request)

    process_time = time.time() - start_time
    response.headers["X-Process-Time"] = str(process_time)

    return response


# Global exception handler
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    log_activity(
        f"Unhandled Exception on {request.url}: {str(exc)}",
        level="error",
    )

    return JSONResponse(
        status_code=500,
        content={
            "detail": "Internal server error. Please try again later."
        },
    )


# API routes
app.include_router(api_router)


# Health check (exposed at both /health and /api/health for Vercel rewrites)
@app.get("/health", tags=["Health"])
@app.get("/api/health", tags=["Health"])
def health_check():
    db_status = "healthy"
    redis_status = "healthy"

    # Check PostgreSQL/database
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        db_status = "unhealthy"

    # Check Redis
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
        "status": "online" if db_status == "healthy" else "degraded",
        "version": settings.VERSION,
        "database": db_status,
        "redis_worker_queue": redis_status,
    }


# Local development only
if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
    )