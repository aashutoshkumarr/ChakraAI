import httpx

from ..core.config import get_settings


class TtsService:
    """Pluggable Text-to-Speech provider (OpenAI Neural TTS; client falls back to Web SpeechSynthesis)."""

    def __init__(self) -> None:
        self._server_tts_unavailable = False

    async def synthesize(
        self,
        *,
        text: str,
        voice: str = "alloy",
        speed: float = 1.0,
        client_api_key: str | None = None,
        client_base_url: str | None = None,
    ) -> bytes:
        settings = get_settings()
        openai_key = client_api_key or settings.openai_api_key
        if not openai_key:
            raise RuntimeError("OpenAI TTS key not configured")
        if not client_api_key and self._server_tts_unavailable:
            raise RuntimeError("Server OpenAI TTS unavailable; use browser synthesis")

        base = (client_base_url or settings.openai_base_url).rstrip("/")
        async with httpx.AsyncClient(timeout=15.0) as client:
            res = await client.post(
                f"{base}/audio/speech",
                headers={
                    "Authorization": f"Bearer {openai_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": "tts-1",
                    "voice": voice or "alloy",
                    "input": text[:1500],
                    "speed": max(0.5, min(2.0, float(speed))),
                    "response_format": "mp3",
                },
            )
            if res.status_code >= 400:
                if not client_api_key and res.status_code in (400, 401, 403, 429):
                    self._server_tts_unavailable = True
                raise RuntimeError(f"TTS HTTP {res.status_code}")
            return res.content
