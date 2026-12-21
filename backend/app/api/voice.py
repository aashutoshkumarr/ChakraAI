import base64
from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel

from ..voice.stt import SttService
from ..voice.tts import TtsService

router = APIRouter(prefix="/api/v1/voice", tags=["voice"])
stt_service = SttService()
tts_service = TtsService()


class TranscribeBody(BaseModel):
    audioBase64: str
    mimeType: str = "audio/wav"
    lang: str = "en"
    provider: str | None = None
    apiKey: str | None = None
    baseUrl: str | None = None


class TtsBody(BaseModel):
    text: str
    voice: str = "alloy"
    speed: float = 1.0
    apiKey: str | None = None
    baseUrl: str | None = None


@router.post("/transcribe")
async def transcribe_audio(body: TranscribeBody):
    if not body.audioBase64:
        raise HTTPException(status_code=400, detail="audioBase64 is required")
    try:
        raw = base64.b64decode(body.audioBase64)
        text, provider_used = await stt_service.transcribe(
            audio_bytes=raw,
            mime_type=body.mimeType,
            language=body.lang,
            provider=body.provider,
            client_api_key=body.apiKey,
            client_base_url=body.baseUrl,
        )
        return {"text": text, "provider_used": provider_used}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/tts")
async def synthesize_speech(body: TtsBody):
    if not body.text.strip():
        raise HTTPException(status_code=400, detail="text is required")
    try:
        audio_bytes = await tts_service.synthesize(
            text=body.text,
            voice=body.voice,
            speed=body.speed,
            client_api_key=body.apiKey,
            client_base_url=body.baseUrl,
        )
        return Response(content=audio_bytes, media_type="audio/mpeg")
    except Exception:
        # Cleanly signal browser Web SpeechSynthesis fallback without throwing HTTP 4xx noise
        return Response(status_code=204, headers={"X-TTS-Fallback": "browser"})
