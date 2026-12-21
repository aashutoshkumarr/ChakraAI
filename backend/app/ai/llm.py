import re

import httpx

from ..core.config import get_settings
from ..voice.interruption import CancellationToken


def clean_plain_text(text: str) -> str:
    """Remove raw markdown / special formatting characters so AI text reads naturally."""
    if not text:
        return ""
    cleaned = text.replace("\r\n", "\n")
    # Strip markdown bold / italic wrappers (**text**, __text__, *text*)
    cleaned = re.sub(r"\*\*(.*?)\*\*", r"\1", cleaned)
    cleaned = re.sub(r"__(.*?)__", r"\1", cleaned)
    cleaned = re.sub(r"(?<!\w)\*([^*\n]+)\*(?!\w)", r"\1", cleaned)
    # Strip code fences and inline backticks
    cleaned = re.sub(r"```[a-zA-Z0-9_-]*\n?", "", cleaned)
    cleaned = cleaned.replace("`", "")
    # Strip markdown headings (## Heading -> Heading) and task checkboxes (- [ ] Task -> Task)
    cleaned = re.sub(r"(?m)^\s*#{1,6}\s+", "", cleaned)
    cleaned = re.sub(r"(?m)^\s*[-*•]\s*\[\s*[xX ]?\s*\]\s*", "", cleaned)
    cleaned = re.sub(r"(?m)^\s*[-*]\s+", "", cleaned)
    # Clean stray asterisk pairs or leading hashes
    cleaned = cleaned.replace("**", "").replace("###", "").replace("##", "")
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


class LlmEngine:
    """
    Provider-agnostic LLM inference engine supporting:
    - OpenAI / compatible API
    - Google Gemini API
    - Built-in adaptive fallback (zero-setup / quota-safe)
    """

    def __init__(self) -> None:
        self._openai_rate_limited = False

    async def generate(
        self,
        *,
        system_prompt: str,
        messages: list[dict],
        provider: str = "auto",
        api_key: str | None = None,
        model: str | None = None,
        base_url: str | None = None,
        cancel_token: CancellationToken | None = None,
    ) -> tuple[str, str]:
        if cancel_token:
            cancel_token.raise_if_cancelled()

        settings = get_settings()
        use_gemini_key = (api_key if provider == "gemini" else None) or settings.gemini_api_key
        use_openai_key = (api_key if provider == "openai" else None) or settings.openai_api_key

        if provider in ("gemini", "auto") and use_gemini_key:
            try:
                reply = await self._call_gemini(
                    api_key=use_gemini_key,
                    model=model or settings.gemini_model,
                    system_prompt=system_prompt,
                    messages=messages,
                    cancel_token=cancel_token,
                )
                if reply:
                    return clean_plain_text(reply), "gemini"
            except Exception:
                if provider == "gemini":
                    pass

        if provider in ("openai", "auto") and use_openai_key and not (provider == "auto" and self._openai_rate_limited):
            try:
                reply = await self._call_openai(
                    api_key=use_openai_key,
                    model=model or settings.openai_model,
                    base_url=base_url or settings.openai_base_url,
                    system_prompt=system_prompt,
                    messages=messages,
                    cancel_token=cancel_token,
                )
                if reply:
                    return clean_plain_text(reply), "openai"
            except Exception as exc:
                if "401" in str(exc) or "429" in str(exc):
                    self._openai_rate_limited = True

        return "", "built-in"

    async def _call_gemini(
        self,
        *,
        api_key: str,
        model: str,
        system_prompt: str,
        messages: list[dict],
        cancel_token: CancellationToken | None,
    ) -> str:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        contents = [
            {
                "role": "model" if m["role"] == "assistant" else "user",
                "parts": [{"text": m["content"]}],
            }
            for m in messages[-14:]
        ]
        async with httpx.AsyncClient(timeout=20.0) as client:
            res = await client.post(
                url,
                json={
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": contents,
                    "generationConfig": {"temperature": 0.65, "maxOutputTokens": 400},
                },
            )
            if cancel_token:
                cancel_token.raise_if_cancelled()
            if res.status_code >= 400:
                raise RuntimeError(f"Gemini HTTP {res.status_code}")
            data = res.json()
            parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            return "".join(p.get("text", "") for p in parts).strip()

    async def _call_openai(
        self,
        *,
        api_key: str,
        model: str,
        base_url: str,
        system_prompt: str,
        messages: list[dict],
        cancel_token: CancellationToken | None,
    ) -> str:
        url = f"{base_url.rstrip('/')}/chat/completions"
        full = [{"role": "system", "content": system_prompt}, *messages[-14:]]
        async with httpx.AsyncClient(timeout=20.0) as client:
            res = await client.post(
                url,
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={"model": model, "messages": full, "temperature": 0.65, "max_tokens": 400},
            )
            if cancel_token:
                cancel_token.raise_if_cancelled()
            if res.status_code >= 400:
                raise RuntimeError(f"OpenAI HTTP {res.status_code}")
            data = res.json()
            return (data.get("choices", [{}])[0].get("message", {}).get("content") or "").strip()
