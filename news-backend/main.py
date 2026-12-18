import asyncio
import math
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Dict, Optional, Tuple

from fastapi import FastAPI, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import uvicorn

from config import PORT, FRONTEND_ORIGINS
from database import init_db, get_articles, get_sources_health, get_connection
from scheduler import start_scheduler, stop_scheduler
from fetcher import fetch_all_sources
from ai_briefing import generate_daily_briefing

RATE_LIMIT_WINDOW_SECONDS = 60
NEWS_RATE_LIMIT_MAX = 60
BRIEFING_RATE_LIMIT_MAX = 20
FETCH_RATE_LIMIT_MAX = 10
MAX_REQUEST_BODY_BYTES = 65_536
MAX_QUERY_STRING_LENGTH = 1024

_rate_limit_store: Dict[str, Tuple[int, float]] = {}


def reset_rate_limits() -> None:
    """Clear in-memory rate limit buckets (primarily for test isolation)."""
    _rate_limit_store.clear()


def _resolve_endpoint_limit(path: str) -> Tuple[str, int]:
    if path == "/briefing":
        return "briefing", BRIEFING_RATE_LIMIT_MAX
    if path == "/fetch-now":
        return "fetch", FETCH_RATE_LIMIT_MAX
    return "news", NEWS_RATE_LIMIT_MAX


def check_rate_limit(identity_key: str, limit: int, now_ts: Optional[float] = None) -> Dict[str, int | bool]:
    """Fixed 60-second per-IP bucket limiter returning HTTP rate-limit metadata."""
    now = now_ts if now_ts is not None else time.monotonic()
    if len(_rate_limit_store) > 1000:
        expired = [k for k, (_, reset_at) in _rate_limit_store.items() if reset_at <= now]
        for k in expired:
            del _rate_limit_store[k]

    bucket = _rate_limit_store.get(identity_key)
    if bucket is None or bucket[1] <= now:
        reset_at = now + RATE_LIMIT_WINDOW_SECONDS
        count = 0
    else:
        count, reset_at = bucket

    if count >= limit:
        retry_after = max(1, math.ceil(reset_at - now))
        return {
            "allowed": False,
            "limit": limit,
            "remaining": 0,
            "retry_after": retry_after,
            "reset_epoch": int(time.time()) + retry_after,
        }

    count += 1
    _rate_limit_store[identity_key] = (count, reset_at)
    return {
        "allowed": True,
        "limit": limit,
        "remaining": max(0, limit - count),
        "retry_after": 0,
        "reset_epoch": int(time.time()) + max(1, math.ceil(reset_at - now)),
    }


def _extract_client_ip(request: Request) -> str:
    forwarded_for = request.headers.get("x-forwarded-for")
    if forwarded_for:
        return forwarded_for.split(",")[0].strip() or "unknown"
    real_ip = request.headers.get("x-real-ip")
    if real_ip:
        return real_ip.strip() or "unknown"
    return request.client.host if request.client and request.client.host else "unknown"

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Initialize SQLite schema and start 15-minute background scheduler
    print("[Life OS News Backend] Initializing SQLite database...")
    init_db()
    print(f"[Life OS News Backend] Starting 15-minute background fetch scheduler...")
    start_scheduler()
    yield
    # Shutdown
    print("[Life OS News Backend] Stopping background scheduler...")
    stop_scheduler()

app = FastAPI(
    title="Life OS — Jarvis News Intelligence API",
    description="High-performance, zero-cost personal news backend aggregating Chennai, India, and Global intelligence.",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS configuration strictly limited to explicit production and localhost origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.middleware("http")
async def enforce_security_and_limits(request: Request, call_next):
    # 1. Explicit CORS origin enforcement
    origin = request.headers.get("origin")
    cleaned_origin = origin.strip() if origin is not None else None
    if cleaned_origin is not None and cleaned_origin not in FRONTEND_ORIGINS:
        return JSONResponse(
            status_code=403,
            content={"error": "Forbidden: origin not allowed by CORS policy."},
            headers={"Vary": "Origin", "Cache-Control": "no-store"},
        )

    origin_headers = (
        {"Access-Control-Allow-Origin": cleaned_origin, "Access-Control-Allow-Credentials": "true", "Vary": "Origin"}
        if cleaned_origin in FRONTEND_ORIGINS
        else {}
    )

    if request.method == "OPTIONS":
        return await call_next(request)

    # 2. Query string & payload size protection
    query_str = request.url.query or ""
    if len(query_str) > MAX_QUERY_STRING_LENGTH:
        return JSONResponse(
            status_code=414,
            content={"error": "URI Too Long: query string exceeds maximum allowed length."},
            headers={**origin_headers, "Cache-Control": "no-store"},
        )

    content_length_raw = request.headers.get("content-length")
    if content_length_raw:
        try:
            content_length = int(content_length_raw)
        except ValueError:
            return JSONResponse(
                status_code=400,
                content={"error": "Invalid Content-Length header."},
                headers={**origin_headers, "Cache-Control": "no-store"},
            )
        if content_length > MAX_REQUEST_BODY_BYTES:
            return JSONResponse(
                status_code=413,
                content={"error": f"Payload Too Large: request body exceeds {MAX_REQUEST_BODY_BYTES} bytes."},
                headers={**origin_headers, "Cache-Control": "no-store"},
            )

    if request.method in ("POST", "PUT", "PATCH"):
        body_bytes = await request.body()
        if len(body_bytes) > MAX_REQUEST_BODY_BYTES:
            return JSONResponse(
                status_code=413,
                content={"error": f"Payload Too Large: request body exceeds {MAX_REQUEST_BODY_BYTES} bytes."},
                headers={**origin_headers, "Cache-Control": "no-store"},
            )

    # 3. Per-IP sliding/fixed-window rate limiting
    scope, limit = _resolve_endpoint_limit(request.url.path)
    client_ip = _extract_client_ip(request)
    rate_state = check_rate_limit(f"{scope}:{client_ip}", limit)
    rate_headers = {
        "X-RateLimit-Limit": str(rate_state["limit"]),
        "X-RateLimit-Remaining": str(rate_state["remaining"]),
        "X-RateLimit-Reset": str(rate_state["reset_epoch"]),
    }

    if not rate_state["allowed"]:
        retry_after = str(rate_state["retry_after"])
        return JSONResponse(
            status_code=429,
            content={
                "error": f"Too Many Requests: exceeded {rate_state['limit']} requests/minute. Retry in {retry_after}s."
            },
            headers={
                **origin_headers,
                **rate_headers,
                "Retry-After": retry_after,
                "Cache-Control": "no-store",
            },
        )

    response = await call_next(request)
    for k, v in rate_headers.items():
        response.headers.setdefault(k, v)
    return response

@app.get("/health")
def get_health():
    """System health check & database statistics."""
    try:
        conn = get_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) AS total FROM articles")
        count = cursor.fetchone()["total"]
        conn.close()
        db_status = "connected"
    except Exception as e:
        count = 0
        db_status = f"error: {str(e)}"

    return {
        "status": "healthy",
        "service": "Life OS Jarvis News Engine",
        "database": db_status,
        "total_articles": count,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }

@app.get("/sources/health")
def get_sources_status():
    """Returns the last fetch health and article yield for every active news source."""
    health_records = get_sources_health()
    total_sources = len(health_records)
    healthy_sources = sum(1 for r in health_records if r["last_status"] == "OK")

    return {
        "total_configured_sources": total_sources,
        "healthy_sources": healthy_sources,
        "sources": health_records,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }

@app.get("/news")
def get_news_feed(
    category: Optional[str] = Query(None, description="Category filter (Local, Regional, National, World, etc.)"),
    source: Optional[str] = Query(None, description="Source filter (e.g., 'The Hindu (Chennai)', 'NDTV')"),
    search: Optional[str] = Query(None, description="Keyword search in title, description, or source"),
    limit: int = Query(50, ge=1, le=200, description="Max number of articles to return"),
):
    """Returns news articles sorted by real publication time descending."""
    articles = get_articles(category=category, source=source, search=search, limit=limit)
    return {
        "count": len(articles),
        "filter": {
            "category": category or "All",
            "source": source or "All",
            "search": search or None,
        },
        "articles": articles,
    }

@app.get("/briefing")
async def get_briefing():
    """Generates or retrieves the 30-minute cached Jarvis executive briefing."""
    return await generate_daily_briefing()

@app.post("/fetch-now")
async def trigger_fetch():
    """Allows manual on-demand refresh of news sources."""
    result = await asyncio.to_thread(fetch_all_sources)
    return result

if __name__ == "__main__":
    uvicorn.run("main:app", host="127.0.0.1", port=PORT, reload=False)

