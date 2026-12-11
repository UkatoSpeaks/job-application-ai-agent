from loguru import logger
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.core.config import settings

def get_engine():
    database_url = settings.DATABASE_URL
    # Only psycopg 3 is installed; SQLAlchemy defaults postgres URLs to psycopg2.
    for prefix in ("postgres://", "postgresql://"):
        if database_url.startswith(prefix):
            database_url = "postgresql+psycopg://" + database_url[len(prefix):]
    if "postgresql" in database_url:
        try:
            # Generous timeout: a slow Postgres start must not silently fall back to throwaway SQLite
            engine = create_engine(database_url, connect_args={"connect_timeout": 10}, pool_pre_ping=True)
            with engine.connect() as conn:
                pass
            return engine
        except Exception as e:
            logger.warning("PostgreSQL connection failed ({}). Falling back to local SQLite database.", e)
            sqlite_url = "sqlite:///./app.db"
            return create_engine(sqlite_url, connect_args={"check_same_thread": False})
    else:
        return create_engine(database_url, connect_args={"check_same_thread": False})

engine = get_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
