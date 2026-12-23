import logging
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker, declarative_base
from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

db_url = settings.DATABASE_URL
# Render/Neon/Heroku often supply postgres:// which SQLAlchemy 2 requires as postgresql://
if db_url.startswith("postgres://"):
    db_url = db_url.replace("postgres://", "postgresql://", 1)
# Neon serverless Postgres requires SSL; ensure sslmode=require if not specified
if "neon.tech" in db_url and "sslmode=" not in db_url:
    sep = "&" if "?" in db_url else "?"
    db_url = f"{db_url}{sep}sslmode=require"
connect_args = {}

if db_url.startswith("sqlite"):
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
        engine = create_engine(db_url, pool_pre_ping=True, pool_recycle=300, future=True)
    except Exception as exc:
        logger.warning("Could not initialize database engine (%s), falling back to SQLite", type(exc).__name__)
        db_url = "sqlite:///./typeverse.db"
        engine = create_engine(db_url, connect_args={"check_same_thread": False}, future=True)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
