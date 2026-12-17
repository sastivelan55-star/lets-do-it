import os
from pathlib import Path
from dotenv import load_dotenv

# Load .env file from the current directory or news-backend directory
backend_dir = Path(__file__).resolve().parent
env_path = backend_dir / ".env"
load_dotenv(dotenv_path=env_path)

# API Keys (all optional with graceful fallbacks)
GUARDIAN_KEY = os.getenv("GUARDIAN_KEY", "").strip()
CURRENTS_KEY = os.getenv("CURRENTS_KEY", "").strip()
NEWSDATA_KEY = os.getenv("NEWSDATA_KEY", "").strip()
ANTHROPIC_KEY = os.getenv("ANTHROPIC_KEY", "").strip()

# AI Model Configuration
CLAUDE_MODEL = os.getenv("CLAUDE_MODEL", "claude-3-haiku-20240307").strip()

# Server & Security
PORT = int(os.getenv("PORT", "8000"))
# Explicit CORS allowlist (no wildcards or permissive regex patterns)
EXPLICIT_ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "https://lets-do-it-cr4w.vercel.app",
]
raw_origins = os.getenv("FRONTEND_ORIGINS", ",".join(EXPLICIT_ALLOWED_ORIGINS))
_filtered_origins = [
    o.strip()
    for o in raw_origins.split(",")
    if o.strip() in EXPLICIT_ALLOWED_ORIGINS
]
# Always permit the explicit local dev and production Vercel origins only
FRONTEND_ORIGINS = list(EXPLICIT_ALLOWED_ORIGINS) if not _filtered_origins else list(
    dict.fromkeys([*_filtered_origins, *EXPLICIT_ALLOWED_ORIGINS])
)

# Database path
DB_PATH = str(backend_dir / "news.db")

# Scheduler frequency (15 minutes strictly per requirement)
FETCH_INTERVAL_MINUTES = 15

# Global HTTP Request Settings
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36 LifeOS-Jarvis/1.0"
REQUEST_TIMEOUT = 14.0

