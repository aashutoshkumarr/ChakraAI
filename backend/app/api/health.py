from fastapi import APIRouter

from ..core.config import get_settings

router = APIRouter(prefix="/api/v1", tags=["health"])


@router.get("/health")
async def health_check():
    settings = get_settings()
    return {
        "ok": True,
        "app": settings.app_name,
        "environment": settings.environment,
        "serverKeys": {
            "gemini": bool(settings.gemini_api_key),
            "openai": bool(settings.openai_api_key),
        },
    }
