import base64
import httpx

from ..core.config import get_settings


class SttService:
    """Pluggable Speech-to-Text provider (OpenAI Whisper or Gemini Audio)."""

    async def transcribe(
        self,
        *,
        audio_bytes: bytes,
        mime_type: str = "audio/wav",
        language: str = "en",
        provider: str | None = None,
        client_api_key: str | None = None,
        client_base_url: str | None = None,
    ) -> tuple[str, str]:
        settings = get_settings()
        openai_key = (client_api_key if provider == "openai" else None) or settings.openai_api_key
        gemini_key = (client_api_key if provider == "gemini" else None) or settings.gemini_api_key

        if openai_key and provider != "gemini":
            base = (client_base_url or settings.openai_base_url).rstrip("/")
            async with httpx.AsyncClient(timeout=25.0) as client:
                res = await client.post(
                    f"{base}/audio/transcriptions",
                    headers={"Authorization": f"Bearer {openai_key}"},
                    data={"model": "whisper-1", "language": language.split("-")[0]},
                    files={"file": ("speech.wav", audio_bytes, mime_type)},
                )
                if res.status_code >= 400:
                    raise RuntimeError(f"STT HTTP {res.status_code}: {res.text[:200]}")
                return res.json().get("text", "").strip(), "openai-whisper"

        if gemini_key:
            b64 = base64.b64encode(audio_bytes).decode("ascii")
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{settings.gemini_model}:generateContent?key={gemini_key}"
            )
            payload = {
                "contents": [
                    {
                        "role": "user",
                        "parts": [
                            {
                                "text": (
                                    "Transcribe the spoken audio verbatim with normal punctuation. "
                                    "Return only the spoken words, or an empty string if silent."
                                )
                            },
                            {"inlineData": {"mimeType": mime_type, "data": b64}},
                        ],
                    }
                ],
                "generationConfig": {"temperature": 0},
            }
            async with httpx.AsyncClient(timeout=25.0) as client:
                res = await client.post(url, json=payload)
                if res.status_code >= 400:
                    raise RuntimeError(f"Gemini STT HTTP {res.status_code}: {res.text[:200]}")
                data = res.json()
                parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                text = "".join(p.get("text", "") for p in parts).strip()
                return text, "gemini-audio"

        raise RuntimeError("No STT API key available; use Chrome/Edge Web Speech STT or configure Gemini/OpenAI key.")
