from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from ..core.config import get_settings


class Base(DeclarativeBase):
    pass


_engine = None
_session_factory = None


def get_engine():
    global _engine
    if _engine is None:
        settings = get_settings()
        _engine = create_async_engine(settings.database_url, echo=False, future=True)
    return _engine


def get_session_factory():
    global _session_factory
    if _session_factory is None:
        _session_factory = async_sessionmaker(get_engine(), class_=AsyncSession, expire_on_commit=False)
    return _session_factory


async def init_db() -> None:
    from sqlalchemy import text
    from . import models  # noqa: F401

    engine = get_engine()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        res = await conn.execute(text("PRAGMA table_info(interview_reports)"))
        cols = {row[1] for row in res.fetchall()}
        if "criteria_breakdown" not in cols:
            await conn.execute(
                text("ALTER TABLE interview_reports ADD COLUMN criteria_breakdown JSON DEFAULT '{}'")
            )


async def get_db():
    factory = get_session_factory()
    async with factory() as session:
        yield session
