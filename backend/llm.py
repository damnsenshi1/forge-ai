"""Yapay zekâ katmanı.

Bütün sağlayıcılar OpenAI uyumlu aynı uçla konuşur; yeni model eklemek tek
satırdır. Ücretsiz bir modelin kotası dolarsa sıradaki ücretsiz modele geçilir.
Ücretli modele kendiliğinden ASLA geçilmez.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
from collections.abc import AsyncIterator
from dataclasses import dataclass

import httpx

log = logging.getLogger("forge.llm")


@dataclass(frozen=True)
class Provider:
    name: str
    base: str
    key_env: str


@dataclass(frozen=True)
class Model:
    key: str
    provider: str
    model: str
    label: str
    free: bool = True
    vision: bool = False


PROVIDERS = {
    "gemini": Provider("Google Gemini", "https://generativelanguage.googleapis.com/v1beta/openai", "GEMINI_API_KEY"),
    "openrouter": Provider("OpenRouter", "https://openrouter.ai/api/v1", "OPENROUTER_API_KEY"),
    "anthropic": Provider("Anthropic", "https://api.anthropic.com/v1", "ANTHROPIC_API_KEY"),
}

# Sıra önemlidir: ilk kullanılabilir model varsayılandır, yedekleme de bu sırayla.
MODELS = [
    Model("gemini-flash", "gemini", "gemini-3.8-flash", "Gemini 3.8 Flash", vision=True),
    Model("gemini-flash-36", "gemini", "gemini-3.6-flash", "Gemini 3.6 Flash", vision=True),
    Model("glm", "openrouter", "z-ai/glm-5.3:free", "GLM 5.3"),
    Model("flint", "openrouter", "recursive/flint-v1.1:free", "Flint 1.1"),
    Model("gemini-lite", "gemini", "gemini-3.5-flash-lite", "Gemini 3.5 Flash Lite", vision=True),
    Model("claude-sonnet", "anthropic", "claude-sonnet-5-6", "Claude Sonnet 5.6", free=False, vision=True),
    Model("claude-opus", "anthropic", "claude-opus-5-6", "Claude Opus 5.6", free=False, vision=True),
]


class LlmError(Exception):
    """Kullanıcıya olduğu gibi gösterilebilen Türkçe hata."""


class _Try(Exception):
    """Bu model şu an olmadı; sıradaki denensin."""


def _key(m: Model) -> str:
    return os.environ.get(PROVIDERS[m.provider].key_env, "").strip()


def available() -> list[Model]:
    paid = os.environ.get("ALLOW_PAID", "0") == "1"
    return [m for m in MODELS if _key(m) and (m.free or paid)]


def default_key() -> str:
    models = available()
    return models[0].key if models else MODELS[0].key


def _chain(key: str | None, needs_vision: bool) -> list[Model]:
    usable = [m for m in available() if m.vision or not needs_vision]
    chosen = [m for m in usable if m.key == key]
    return chosen + [m for m in usable if m.free and m.key != key]


async def _stream_one(client: httpx.AsyncClient, m: Model, messages: list[dict]) -> AsyncIterator[str]:
    body = {"model": m.model, "messages": messages, "stream": True}
    if m.provider == "anthropic":
        body["max_tokens"] = 32000
    finished = None
    async with client.stream(
        "POST", f"{PROVIDERS[m.provider].base}/chat/completions", json=body,
        headers={"Authorization": f"Bearer {_key(m)}"},
    ) as r:
        if r.status_code != 200:
            detail = (await r.aread())[:400].decode("utf-8", "replace")
            log.warning("model %s -> %s: %s", m.model, r.status_code, detail)
            raise _Try(str(r.status_code))
        async for line in r.aiter_lines():
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                break
            try:
                event = json.loads(data)
            except ValueError:
                continue
            if event.get("error"):
                log.warning("model %s akış hatası: %s", m.model, str(event["error"])[:400])
                raise _Try("stream")
            for choice in event.get("choices") or []:
                finished = choice.get("finish_reason") or finished
                text = (choice.get("delta") or {}).get("content")
                if text:
                    yield text
    if finished == "length":
        log.warning("model %s cevabı uzunluk sınırında kesildi", m.model)


async def complete(messages: list[dict], key: str | None, on_text, needs_vision: bool = False,
                   client: httpx.AsyncClient | None = None) -> tuple[str, Model]:
    """Cevabı akıtır; on_text(şu ana kadarki bütün metin). (metin, kullanılan model) döner."""
    chain = _chain(key, needs_vision)
    if not chain:
        raise LlmError("Resim okuyabilen bir model bağlı değil." if needs_vision and available()
                       else "Yapay zekâ anahtarı girilmemiş. Sunucuya GEMINI_API_KEY eklenmeli.")
    own = client is None
    client = client or httpx.AsyncClient(timeout=httpx.Timeout(180, connect=20))
    codes: list[str] = []
    try:
        for m in chain:
            for attempt in range(2):
                text = ""
                try:
                    async for piece in _stream_one(client, m, messages):
                        text += piece
                        on_text(text)
                    if text.strip():
                        return text.strip(), m
                    codes.append("empty")
                    break
                except (_Try, httpx.HTTPError) as e:
                    on_text("")
                    code = str(e) if isinstance(e, _Try) else "network"
                    if not isinstance(e, _Try):
                        log.warning("model %s bağlantı hatası: %r", m.model, e)
                    # Geçici sunucu hatasında bir kez daha dene; kota/anahtar hatasında bekleme.
                    if attempt == 0 and code in ("500", "502", "503", "504", "network", "stream"):
                        await asyncio.sleep(2)
                        continue
                    codes.append(code)
                    break
    finally:
        if own:
            await client.aclose()
    if codes and all(c in ("401", "403") for c in codes):
        raise LlmError("Yapay zekâ anahtarı geçersiz görünüyor. Sunucudaki anahtarı kontrol et.")
    if "429" in codes:
        raise LlmError("Ücretsiz yapay zekâ hakkı şu an doldu. Biraz sonra ya da yarın tekrar dene.")
    raise LlmError("Yapay zekâ şu an cevap vermiyor. Biraz sonra tekrar dene.")
