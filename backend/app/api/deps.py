import asyncio
from fastapi import Depends, Header
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.security import decode_access_token, hash_password
from ..database.db import get_db
from ..database.models import User
from ..database.repositories import InterviewRepository

_demo_user_lock = asyncio.Lock()


async def get_current_user(
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> User:
    repo = InterviewRepository(db)

    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        payload = decode_access_token(token)
        if payload and payload.get("sub"):
            user = await repo.get_user_by_id(payload["sub"])
            if user:
                return user

    # Concurrency-safe demo candidate fallback for zero-friction local evaluation
    demo_email = "candidate@chakra.ai"
    demo = await repo.get_user_by_email(demo_email)
    if demo:
        return demo

    async with _demo_user_lock:
        demo = await repo.get_user_by_email(demo_email)
        if demo:
            return demo
        try:
            return await repo.create_user(
                email=demo_email,
                name="Candidate",
                password_hash=hash_password("chakra-demo-pass"),
            )
        except IntegrityError:
            await db.rollback()
            existing = await repo.get_user_by_email(demo_email)
            if existing:
                return existing
            raise
