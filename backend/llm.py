"""Yapay zekâ katmanı.

Gemini kendi ucuyla (x-goog-api-key), diğerleri OpenAI uyumlu uçla konuşur; yeni
model eklemek tek satırdır. Ücretsiz bir modelin kotası dolarsa sıradaki ücretsiz modele geçilir.
Ücretli modele kendiliğinden ASLA geçilmez.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import time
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
    "gemini": Provider("Google Gemini", "https://generativelanguage.googleapis.com/v1beta", "GEMINI_API_KEY"),
    "openrouter": Provider("OpenRouter", "https://openrouter.ai/api/v1", "OPENROUTER_API_KEY"),
    # Resim üretimiyle aynı anahtar; günlük ücretsiz hak ortaktır, bitince hata döner, ücret yazmaz.
    "cloudflare": Provider("Cloudflare", "https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1", "CLOUDFLARE_API_TOKEN"),
    "anthropic": Provider("Anthropic", "https://api.anthropic.com/v1", "ANTHROPIC_API_KEY"),
}

# Sıra önemlidir: ilk kullanılabilir model varsayılandır, yedekleme de bu sırayla.
MODELS = [
    Model("gemini-flash", "gemini", "gemini-3.8-flash", "Gemini 3.8 Flash", vision=True),
    Model("gemini-flash-36", "gemini", "gemini-3.6-flash", "Gemini 3.6 Flash", vision=True),
    Model("glm", "openrouter", "z-ai/glm-5.3:free", "GLM 5.3"),
    Model("nemotron", "openrouter", "nvidia/nemotron-3-ultra-550b-a55b:free", "Nemotron 3 Ultra"),
    Model("particle", "openrouter", "particle-ai/particle-1:free", "Particle 1", vision=True),
    Model("flint", "openrouter", "recursive/flint-v1.1:free", "Flint 1.1"),
    Model("gpt-oss", "cloudflare", "@cf/openai/gpt-oss-120b", "GPT-OSS 120B"),
    Model("glm-flash", "cloudflare", "@cf/zai-org/glm-4.7-flash", "GLM 4.7 Flash"),
    Model("nemotron-vl", "openrouter", "nvidia/nemotron-3.5-super-vl:free", "Nemotron 3.5 VL", vision=True),
    Model("gemini-lite", "gemini", "gemini-3.5-flash-lite", "Gemini 3.5 Flash Lite", vision=True),
    Model("claude-sonnet", "anthropic", "claude-sonnet-5-6", "Claude Sonnet 5.6", free=False, vision=True),
    Model("claude-opus", "anthropic", "claude-opus-5-6", "Claude Opus 5.6", free=False, vision=True),
]


# En hızlı model: açılış yazısı ve gecikmiş sohbet cevapları için.
QUICK = "gemini-lite"

TEMPORARY = {"500", "502", "503", "504", "network", "stream"}


class LlmError(Exception):
    """Kullanıcıya olduğu gibi gösterilebilen Türkçe hata."""


class _Try(Exception):
    """Bu model şu an olmadı; sıradaki denensin."""


def _key(m: Model) -> str:
    if m.provider == "cloudflare" and not os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip():
        return ""
    return os.environ.get(PROVIDERS[m.provider].key_env, "").strip()


def available() -> list[Model]:
    paid = os.environ.get("ALLOW_PAID", "0") == "1"
    return [m for m in MODELS if _key(m) and (m.free or paid)]


def default_key() -> str:
    models = available()
    return models[0].key if models else MODELS[0].key


# Yoğun ya da cevapsız modeller bu süre boyunca en sona bırakılır (saniye).
COOLDOWN = 180
_BUSY: dict[str, float] = {}
# Cevabın ilk parçası için en uzun bekleme; sonra sıradaki modele geçilir.
FIRST_WAIT = 45
# Model bu kadar süre hiç ses vermezse beklerken sıradaki de çağrılır; önce yazan kazanır.
HEDGE_WAIT = 7
CHAT_HEDGE = 3
# Yanıtın başındaki hızlı "şunları yapacağım" yazısı için bekleme.
OPENING = True
OPENING_FIRST, OPENING_ALL = 4, 9
# Hepsi yoğunsa ikinci turdan önceki ara.
ROUND_WAIT = 3


def _chain(key: str | None, needs_vision: bool, chat: bool = False) -> list[Model]:
    usable = [m for m in available() if m.vision or not needs_vision]
    chosen = [m for m in usable if m.key == key]
    rest = [m for m in usable if m.free and m.key != key]
    if chat:  # düz sohbette seçilen model gecikirse hemen en hızlısı devreye girer
        rest.sort(key=lambda m: m.key != QUICK)
    chain = chosen + rest
    now = time.monotonic()
    return sorted(chain, key=lambda m: _BUSY.get(m.key, 0) > now)


def _gemini_body(messages: list[dict]) -> dict:
    """OpenAI biçimindeki sohbeti Gemini'nin kendi biçimine çevirir."""
    contents: list[dict] = []
    system = []
    for msg in messages:
        raw = msg["content"]
        parts = []
        for part in raw if isinstance(raw, list) else [{"type": "text", "text": raw}]:
            if part["type"] == "text":
                parts.append({"text": part["text"]})
            else:
                head, data = part["image_url"]["url"].split(",", 1)
                parts.append({"inline_data": {"mime_type": head[5:].split(";")[0], "data": data}})
        if msg["role"] == "system":
            system += parts
            continue
        role = "model" if msg["role"] == "assistant" else "user"
        # Aynı taraf art arda gelirse (yarım kalan cevap) tek tur yapılır.
        if contents and contents[-1]["role"] == role:
            contents[-1]["parts"] += parts
        else:
            contents.append({"role": role, "parts": parts})
    return {"contents": contents, "system_instruction": {"parts": system}}


def _pieces(event: dict) -> tuple[str, str | None]:
    """Akış olayından (metin, bitiş nedeni); iki biçimi de okur."""
    text, finished = "", None
    for c in event.get("candidates") or []:
        finished = c.get("finishReason") or finished
        text += "".join(p.get("text", "") for p in (c.get("content") or {}).get("parts") or [] if not p.get("thought"))
    for c in event.get("choices") or []:
        finished = c.get("finish_reason") or finished
        text += (c.get("delta") or {}).get("content") or ""
    return text, finished


_THINKING_OK = True


def _request(m: Model, messages: list[dict], light: bool = False) -> dict:
    base = PROVIDERS[m.provider].base
    if m.provider == "gemini":
        # Yeni "AQ." anahtarları Bearer olarak reddedilebiliyor; belgelenen başlık bu.
        body = _gemini_body(messages)
        if _THINKING_OK and m.key != QUICK:
            # Düşünme parçaları gösterilmez; modelin çalıştığını belli eder, böylece boşuna yedek çağrılmaz.
            think: dict = {"includeThoughts": True}
            if light:
                think["thinkingLevel"] = "low"
            body["generationConfig"] = {"thinkingConfig": think}
        return {"url": f"{base}/models/{m.model}:streamGenerateContent?alt=sse", "json": body,
                "headers": {"x-goog-api-key": _key(m)}}
    body = {"model": m.model, "messages": messages, "stream": True}
    if m.provider == "anthropic":
        body["max_tokens"] = 32000
    if m.provider == "cloudflare":
        base = base.format(account=os.environ["CLOUDFLARE_ACCOUNT_ID"].strip())
        # Belirtilmezse gpt-oss 256 parçada keser.
        body["max_tokens"] = 24000
        if "gpt-oss" in m.model:
            body["reasoning_effort"] = "low"
    return {"url": f"{base}/chat/completions", "json": body, "headers": {"Authorization": f"Bearer {_key(m)}"}}


async def _stream_one(client: httpx.AsyncClient, m: Model, messages: list[dict], light: bool = False) -> AsyncIterator[str]:
    global _THINKING_OK
    finished = None
    async with client.stream("POST", **_request(m, messages, light)) as r:
        if r.status_code != 200:
            detail = (await r.aread())[:400].decode("utf-8", "replace")
            if r.status_code == 400 and "think" in detail.lower() and _THINKING_OK:
                log.warning("düşünme ayarı kabul edilmedi, kapatılıyor: %s", detail)
                _THINKING_OK = False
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
            text, reason = _pieces(event)
            finished = reason or finished
            yield text  # boş parça "düşünüyor" demektir; bekleme süresi yeniden başlar
    if finished in ("length", "MAX_TOKENS"):
        log.warning("model %s cevabı uzunluk sınırında kesildi", m.model)


async def _pump(client: httpx.AsyncClient, m: Model, messages: list[dict], events: asyncio.Queue, light: bool) -> None:
    """Bir modeli dinler; olanları (model, tür, değer) olarak kuyruğa yazar."""
    stream, heard = _stream_one(client, m, messages, light), False
    try:
        while True:
            try:
                piece = await asyncio.wait_for(anext(stream), 90 if heard else FIRST_WAIT)
            except StopAsyncIteration:
                events.put_nowait((m, "end", ""))
                return
            heard = True
            events.put_nowait((m, "piece", piece))
    except (_Try, httpx.HTTPError, asyncio.TimeoutError) as e:
        if not isinstance(e, _Try):
            log.warning("model %s cevap vermedi: %r", m.model, e)
        events.put_nowait((m, "fail", str(e) if isinstance(e, _Try) else "network"))
    finally:
        await stream.aclose()


async def _race(client: httpx.AsyncClient, chain: list[Model], messages: list[dict], on_text, codes: list[str],
                chat: bool = False) -> tuple[str, Model] | None:
    """Modelleri sırayla dener; susan modeli beklerken sıradakini de başlatır. İlk yazan model cevabı bitirir."""
    events: asyncio.Queue = asyncio.Queue()
    waiting, running = list(chain), {}
    heard: set[str] = set()
    winner, text = None, ""

    def busy(m: Model) -> None:
        _BUSY[m.key] = time.monotonic() + COOLDOWN

    try:
        while waiting or running:
            if not running:
                m = waiting.pop(0)
                running[m.key] = asyncio.create_task(_pump(client, m, messages, events, chat))
            try:
                # Düşündüğünü belli eden bir model varken yenisi çağrılmaz.
                m, kind, value = await asyncio.wait_for(events.get(), (CHAT_HEDGE if chat else HEDGE_WAIT) if waiting and not heard else None)
            except asyncio.TimeoutError:
                m = waiting.pop(0)
                running[m.key] = asyncio.create_task(_pump(client, m, messages, events, chat))
                continue
            if m.key not in running:
                continue
            if kind == "piece":
                heard.add(m.key)
                if not winner and value.strip():
                    winner = m
                    for key in [k for k in running if k != m.key]:
                        running.pop(key).cancel()
                        if key not in heard:
                            busy(next(x for x in chain if x.key == key))
                if winner is m:
                    text += value
                    on_text(text)
                continue
            running.pop(m.key)
            heard.discard(m.key)
            if kind == "end":
                if winner is m:
                    _BUSY.pop(m.key, None)
                    return text.strip(), m
                value = "empty"
            codes.append(value)
            if value in TEMPORARY or value == "429":
                busy(m)
            if winner is m:  # yarıda kesildi: baştan, sıradaki modelle
                winner, text = None, ""
                on_text("")
        return None
    finally:
        for task in running.values():
            task.cancel()
        await asyncio.gather(*running.values(), return_exceptions=True)


async def opening(messages: list[dict], on_text) -> tuple[str, str]:
    """Hızlı ilk söz. ("build", yazı) ya da ("chat", "") döner; olmazsa ("", "") ile sessizce geçilir."""
    m = next((x for x in available() if x.key == QUICK), None)
    if not OPENING or not m or _BUSY.get(m.key, 0) > time.monotonic():
        return "", ""
    raw = ""

    def split() -> tuple[str, str]:
        head, _, rest = raw.lstrip().partition("\n")
        word = head.strip(" *#:.").upper()
        return {"BUILD": "build", "CHAT": "chat"}.get(word, ""), rest.strip()

    async def listen() -> None:
        nonlocal raw
        async with httpx.AsyncClient(timeout=httpx.Timeout(OPENING_ALL, connect=4)) as client:
            stream = _stream_one(client, m, messages)
            try:
                while True:
                    try:
                        raw += await asyncio.wait_for(anext(stream), OPENING_FIRST)
                    except StopAsyncIteration:
                        return
                    kind, text = split()
                    if kind == "chat":
                        return
                    if kind and text:
                        on_text(text)
            finally:
                await stream.aclose()

    try:
        await asyncio.wait_for(listen(), OPENING_ALL)
    except (_Try, httpx.HTTPError, asyncio.TimeoutError) as e:
        log.info("açılış yazısı atlandı: %r", e)
        _BUSY[m.key] = time.monotonic() + 60
        # Yarım kalan plan gösterilmez; asıl model kendi planını yazar.
        on_text("")
        return split()[0], ""
    return split()


async def complete(messages: list[dict], key: str | None, on_text, needs_vision: bool = False, chat: bool = False,
                   client: httpx.AsyncClient | None = None) -> tuple[str, Model]:
    """Cevabı akıtır; on_text(şu ana kadarki bütün metin). (metin, kullanılan model) döner."""
    chain = _chain(key, needs_vision, chat)
    if not chain:
        raise LlmError("Resim okuyabilen bir model bağlı değil." if needs_vision and available()
                       else "Yapay zekâ anahtarı girilmemiş. Sunucuya GEMINI_API_KEY eklenmeli.")
    own = client is None
    client = client or httpx.AsyncClient(timeout=httpx.Timeout(90, connect=15))
    codes: list[str] = []
    try:
        # Yoğun modelde beklemeden sıradakine geçilir; hepsi yoğunsa bir tur daha denenir.
        for turn in range(2):
            if turn:
                if not any(c in TEMPORARY for c in codes):
                    break
                await asyncio.sleep(ROUND_WAIT)
            if done := await _race(client, chain, messages, on_text, codes, chat):
                return done
    finally:
        if own:
            await client.aclose()
    if codes and all(c in ("400", "401", "403") for c in codes):
        raise LlmError("Yapay zekâ anahtarı geçersiz görünüyor. Sunucudaki anahtarı kontrol et.")
    if "429" in codes and not any(c in TEMPORARY for c in codes):
        raise LlmError("Ücretsiz yapay zekâ hakkı şu an doldu. Biraz sonra ya da yarın tekrar dene.")
    if "503" in codes:
        raise LlmError("Ücretsiz modellerin hepsi şu an çok yoğun. Birkaç dakika sonra tekrar dene.")
    raise LlmError("Yapay zekâ şu an cevap vermiyor. Biraz sonra tekrar dene.")
