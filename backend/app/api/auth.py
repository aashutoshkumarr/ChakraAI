from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.security import create_access_token, hash_password, verify_password
from ..database.db import get_db
from ..database.models import User
from ..database.repositories import InterviewRepository
from .deps import get_current_user

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


class RegisterBody(BaseModel):
    email: str
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=6, max_length=128)


class LoginBody(BaseModel):
    email: str
    password: str


class PreferencesBody(BaseModel):
    language: str | None = None
    voice_name: str | None = None
    sensitivity: int | None = Field(default=None, ge=0, le=100)
    mic_gain: float | None = Field(default=None, ge=0.5, le=3.0)
    silence_timeout_ms: int | None = Field(default=None, ge=250, le=3000)
    barge_in_enabled: bool | None = None


@router.post("/register")
async def register(body: RegisterBody, db: AsyncSession = Depends(get_db)):
    repo = InterviewRepository(db)
    existing = await repo.get_user_by_email(body.email.lower().strip())
    if existing:
        raise HTTPException(status_code=409, detail="Email already registered")
    user = await repo.create_user(
        email=body.email.lower().strip(),
        name=body.name.strip(),
        password_hash=hash_password(body.password),
    )
    token = create_access_token(user.id, {"email": user.email, "role": user.role})
    return {"access_token": token, "user": {"id": user.id, "email": user.email, "name": user.name}}


@router.post("/login")
async def login(body: LoginBody, db: AsyncSession = Depends(get_db)):
    repo = InterviewRepository(db)
    user = await repo.get_user_by_email(body.email.lower().strip())
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_access_token(user.id, {"email": user.email, "role": user.role})
    return {"access_token": token, "user": {"id": user.id, "email": user.email, "name": user.name}}


@router.get("/me")
async def me(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    repo = InterviewRepository(db)
    prefs = await repo.get_preferences(user.id)
    return {
        "user": {"id": user.id, "email": user.email, "name": user.name, "role": user.role},
        "preferences": {
            "language": prefs.language if prefs else "en-US",
            "voice_name": prefs.voice_name if prefs else "",
            "sensitivity": prefs.sensitivity if prefs else 78,
            "mic_gain": prefs.mic_gain if prefs else 1.4,
            "silence_timeout_ms": prefs.silence_timeout_ms if prefs else 850,
            "barge_in_enabled": prefs.barge_in_enabled if prefs else True,
        },
    }


@router.put("/preferences")
async def update_preferences(
    body: PreferencesBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = InterviewRepository(db)
    pref = await repo.update_preferences(user.id, body.model_dump(exclude_none=True))
    return {
        "language": pref.language,
        "voice_name": pref.voice_name,
        "sensitivity": pref.sensitivity,
        "mic_gain": pref.mic_gain,
        "silence_timeout_ms": pref.silence_timeout_ms,
        "barge_in_enabled": pref.barge_in_enabled,
    }
