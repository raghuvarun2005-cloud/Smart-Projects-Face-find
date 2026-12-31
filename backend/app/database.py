"""SQLAlchemy database engine, session management, and pgvector initialization."""

import logging
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

connect_args = {}
engine_kwargs = {"pool_pre_ping": True}

if settings.DATABASE_URL.startswith("sqlite"):
    connect_args = {"check_same_thread": False}
    engine_kwargs = {"connect_args": connect_args}
else:
    engine_kwargs.update(
        {
            "pool_size": 10,
            "max_overflow": 20,
            "connect_args": connect_args,
        }
    )

engine = create_engine(settings.DATABASE_URL, **engine_kwargs)

if settings.DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    """Base declarative class for all ORM models."""


def init_db() -> None:
    """Create pgvector extension (when on PostgreSQL) and all database tables."""
    # Import models so metadata is registered
    from app import models  # noqa: F401

    if settings.is_postgres:
        with engine.begin() as conn:
            try:
                conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
                logger.info("PostgreSQL pgvector extension enabled.")
            except Exception as exc:
                logger.warning("Could not enable pgvector extension automatically: %s", exc)

    Base.metadata.create_all(bind=engine)

    # Lightweight idempotent column migration for studio_profiles logo fields
    with engine.begin() as conn:
        try:
            from sqlalchemy import inspect as sa_inspect
            existing_cols = {c["name"] for c in sa_inspect(conn).get_columns("studio_profiles")}
            for col_name, col_type in (
                ("logo_storage_key", "VARCHAR(500)"),
                ("logo_provider", "VARCHAR(32)"),
                ("logo_mime_type", "VARCHAR(64)"),
            ):
                if col_name not in existing_cols:
                    conn.execute(text(f"ALTER TABLE studio_profiles ADD COLUMN {col_name} {col_type}"))
                    logger.info("Added column studio_profiles.%s", col_name)

            video_cols = {c["name"] for c in sa_inspect(conn).get_columns("studio_videos")}
            for col_name, col_type in (
                ("poster_storage_key", "VARCHAR(500)"),
                ("width", "INTEGER"),
                ("height", "INTEGER"),
            ):
                if col_name not in video_cols:
                    conn.execute(text(f"ALTER TABLE studio_videos ADD COLUMN {col_name} {col_type}"))
                    logger.info("Added column studio_videos.%s", col_name)
        except Exception as exc:
            logger.warning("Could not verify studio_profiles logo columns: %s", exc)

    # Create HNSW cosine index on PostgreSQL for fast event-scoped vector similarity search
    if settings.is_postgres:
        with engine.begin() as conn:
            try:
                conn.execute(
                    text(
                        """
                        CREATE INDEX IF NOT EXISTS ix_face_embeddings_vector_hnsw
                        ON face_embeddings
                        USING hnsw (embedding vector_cosine_ops)
                        """
                    )
                )
            except Exception as exc:
                logger.warning("Could not create HNSW vector index (may require pgvector >= 0.5): %s", exc)


def get_db():
    """FastAPI dependency providing a scoped database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
