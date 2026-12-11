import sys

from loguru import logger

from app.core.config import settings


def setup_logging() -> None:
    """Configure loguru once: one stderr sink, level from LOG_LEVEL (default INFO)."""
    logger.remove()
    logger.add(
        sys.stderr,
        level=settings.LOG_LEVEL.upper(),
        format=(
            "<green>{time:YYYY-MM-DD HH:mm:ss.SSS}</green> | "
            "<level>{level: <8}</level> | "
            "<cyan>{name}</cyan>:<cyan>{line}</cyan> - "
            "<level>{message}</level>"
        ),
    )
