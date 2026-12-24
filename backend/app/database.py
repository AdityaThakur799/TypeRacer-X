import importlib.util
import logging
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import sessionmaker, declarative_base
from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

DB_BACKEND = "sqlite"
DB_FALLBACK_REASON = ""


def _normalize_database_url(raw: str) -> str:
    url = (raw or "").strip()
    # Handle accidental "psql 'postgresql://...'" copy-paste from Neon dashboard
    if url.lower().startswith("psql "):
        url = url[5:].strip()
    # Strip matching surrounding quotes
    if len(url) >= 2 and url[0] == url[-1] and url[0] in ("'", '"'):
        url = url[1:-1].strip()
    # Normalize scheme: postgres:// or postgresql+<driver>:// -> postgresql://
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql://", 1)
    elif url.startswith(("postgresql+asyncpg://", "postgresql+psycopg://", "postgresql+psycopg2://", "postgresql+pg8000://")):
        url = "postgresql://" + url.split("://", 1)[1]
    # Neon serverless Postgres: ensure sslmode=require and strip channel_binding
    # (channel_binding=require can fail on older libpq builds inside Debian Slim).
    if "neon.tech" in url and url.startswith("postgresql"):
        parts = urlsplit(url)
        query = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if k.lower() != "channel_binding"]
        if not any(k.lower() == "sslmode" for k, _ in query):
            query.append(("sslmode", "require"))
        url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))
    # Auto-pick whichever sync Postgres driver is installed (psycopg2 or psycopg v3)
    if url.startswith("postgresql://"):
        has_psycopg2 = importlib.util.find_spec("psycopg2") is not None
        has_psycopg3 = importlib.util.find_spec("psycopg") is not None
        if not has_psycopg2 and has_psycopg3:
            url = url.replace("postgresql://", "postgresql+psycopg://", 1)
    return url


raw_url = (settings.DATABASE_URL or "").strip()
db_url = _normalize_database_url(raw_url)
connect_args = {}

if not db_url:
    db_url = "sqlite:///./typeverse.db"
    DB_FALLBACK_REASON = "DATABASE_URL_EMPTY"

if db_url.startswith("sqlite"):
    DB_BACKEND = "sqlite"
    if not DB_FALLBACK_REASON:
        DB_FALLBACK_REASON = "DATABASE_URL_NOT_SET" if raw_url == "sqlite:///./typeverse.db" else "SQLITE_CONFIGURED"
    connect_args = {"check_same_thread": False}
    engine = create_engine(db_url, connect_args=connect_args, future=True)

    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()
else:
    try:
        # pool_recycle=300 prevents stale connections after Neon auto-suspend
        candidate = create_engine(db_url, pool_pre_ping=True, pool_recycle=300, future=True)
        # Verify real connectivity right away so misconfigured URLs are caught loudly
        with candidate.connect() as conn:
            conn.execute(text("SELECT 1"))
        engine = candidate
        DB_BACKEND = engine.dialect.name
        logger.info("Connected to persistent database backend: %s", DB_BACKEND)
    except Exception as exc:
        extra = f":{exc.name}" if isinstance(exc, ModuleNotFoundError) and getattr(exc, "name", None) else ""
        DB_FALLBACK_REASON = f"CONNECT_FAILED:{type(exc).__name__}{extra}"
        logger.error("Could not initialize database engine (%s%s), falling back to SQLite", type(exc).__name__, extra)
        db_url = "sqlite:///./typeverse.db"
        DB_BACKEND = "sqlite"
        engine = create_engine(db_url, connect_args={"check_same_thread": False}, future=True)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
