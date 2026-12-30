# ============================================================
# Unified AI Provider Service — OpenAI & Anthropic
# Respects AI_PROVIDER env var with automatic fallback
# ============================================================
import os
import json
from typing import Any

from src.config.logger import logger

AI_PROVIDER = os.getenv("AI_PROVIDER", "openai").strip().lower()
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip()
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "").strip()
ANTHROPIC_MODEL = os.getenv("CLAUDE_MODEL", "claude-sonnet-4-6").strip()

_openai_client = None
_anthropic_client = None


def _get_openai_client():
    global _openai_client
    if _openai_client is None and OPENAI_API_KEY:
        from openai import AsyncOpenAI
        _openai_client = AsyncOpenAI(api_key=OPENAI_API_KEY)
    return _openai_client


def _get_anthropic_client():
    global _anthropic_client
    if _anthropic_client is None and ANTHROPIC_API_KEY:
        import anthropic
        _anthropic_client = anthropic.AsyncAnthropic(api_key=ANTHROPIC_API_KEY)
    return _anthropic_client


def get_active_provider() -> str:
    if AI_PROVIDER == "openai" and OPENAI_API_KEY:
        return "openai"
    if AI_PROVIDER == "anthropic" and ANTHROPIC_API_KEY:
        return "anthropic"
    if OPENAI_API_KEY:
        return "openai"
    if ANTHROPIC_API_KEY:
        return "anthropic"
    return "none"


def _strip_json_fences(text: str) -> str:
    clean = (text or "").strip()
    if clean.startswith("```"):
        clean = clean.split("\n", 1)[-1]
    if clean.endswith("```"):
        clean = clean.rsplit("```", 1)[0]
    return clean.strip()


async def generate_text(
    system: str,
    messages: list[dict[str, str]],
    max_tokens: int = 1500,
    prefer_provider: str | None = None,
) -> dict[str, Any]:
    """
    Generate text using configured AI provider with graceful fallback.
    Returns: {"text": str, "provider": str, "model": str, "usage": {"input_tokens": int, "output_tokens": int}}
    """
    primary = prefer_provider or get_active_provider()
    providers = [primary]
    for alt in ("openai", "anthropic"):
        if alt not in providers:
            providers.append(alt)

    last_error = None
    for provider in providers:
        if provider == "openai" and _get_openai_client():
            try:
                client = _get_openai_client()
                oai_messages = [{"role": "system", "content": system}] + [
                    {"role": m["role"], "content": m["content"]} for m in messages
                ]
                resp = await client.chat.completions.create(
                    model=OPENAI_MODEL,
                    messages=oai_messages,
                    max_tokens=max_tokens,
                )
                text = (resp.choices[0].message.content or "") if resp.choices else ""
                usage = resp.usage
                return {
                    "text": text,
                    "provider": "openai",
                    "model": OPENAI_MODEL,
                    "usage": {
                        "input_tokens": getattr(usage, "prompt_tokens", 0) if usage else 0,
                        "output_tokens": getattr(usage, "completion_tokens", 0) if usage else 0,
                    },
                }
            except Exception as e:
                last_error = e
                logger.warning(f"[AI] OpenAI failed ({OPENAI_MODEL}): {e}")

        if provider == "anthropic" and _get_anthropic_client():
            try:
                client = _get_anthropic_client()
                resp = await client.messages.create(
                    model=ANTHROPIC_MODEL,
                    max_tokens=max_tokens,
                    system=system,
                    messages=[{"role": m["role"], "content": m["content"]} for m in messages],
                )
                text = resp.content[0].text if resp.content else ""
                return {
                    "text": text,
                    "provider": "anthropic",
                    "model": ANTHROPIC_MODEL,
                    "usage": {
                        "input_tokens": getattr(resp.usage, "input_tokens", 0),
                        "output_tokens": getattr(resp.usage, "output_tokens", 0),
                    },
                }
            except Exception as e:
                last_error = e
                logger.warning(f"[AI] Anthropic failed ({ANTHROPIC_MODEL}): {e}")

    raise RuntimeError(f"No AI provider succeeded. Last error: {last_error}")


async def generate_json(
    system: str,
    user_prompt: str,
    max_tokens: int = 1500,
    fallback: dict | None = None,
) -> dict[str, Any]:
    """Generate and safely parse a JSON object response from the active AI provider."""
    res = await generate_text(
        system=system,
        messages=[{"role": "user", "content": user_prompt}],
        max_tokens=max_tokens,
    )
    clean = _strip_json_fences(res["text"])
    try:
        parsed = json.loads(clean)
        if isinstance(parsed, dict):
            return parsed
        return fallback if fallback is not None else {"data": parsed}
    except json.JSONDecodeError:
        # Try extracting first JSON object block
        start = clean.find("{")
        end = clean.rfind("}")
        if start != -1 and end != -1 and end > start:
            try:
                return json.loads(clean[start:end + 1])
            except json.JSONDecodeError:
                pass
        logger.warning(f"[AI] Failed to parse JSON response: {clean[:200]}")
        return fallback if fallback is not None else {}
