"""Resim üretimi: Cloudflare Workers AI, FLUX.2 klein 4B.

Ücretsiz hesapta günlük hak dolunca Cloudflare hata döner; kendiliğinden ücrete geçilmez.
"""
from __future__ import annotations

import base64
import binascii
import logging
import os

import httpx

log = logging.getLogger("forge.draw")

MODEL = "@cf/black-forest-labs/flux-2-klein-4b"
MAX_PER_REPLY = 4


class DrawError(Exception):
    """Kullanıcıya olduğu gibi gösterilebilen Türkçe hata."""


def _keys() -> tuple[str, str]:
    return os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip(), os.environ.get("CLOUDFLARE_API_TOKEN", "").strip()


def ready() -> bool:
    return all(_keys())


def side(n: int) -> int:
    """Modelin kabul ettiği kenar uzunluğu: 256-1920, 16'nın katı."""
    return max(256, min(1920, round(n / 16) * 16))


async def draw(prompt: str, width: int = 1024, height: int = 1024, client: httpx.AsyncClient | None = None) -> bytes:
    account, token = _keys()
    if not (account and token):
        raise DrawError("Resim üretimi henüz bağlı değil.")
    own = client is None
    client = client or httpx.AsyncClient(timeout=httpx.Timeout(90, connect=15))
    fields = {"prompt": prompt[:2000], "width": str(side(width)), "height": str(side(height))}
    try:
        r = await client.post(
            f"https://api.cloudflare.com/client/v4/accounts/{account}/ai/run/{MODEL}",
            headers={"Authorization": f"Bearer {token}"}, files={k: (None, v) for k, v in fields.items()})
    except httpx.HTTPError as e:
        log.warning("resim sunucusuna ulaşılamadı: %r", e)
        raise DrawError("Resim sunucusu cevap vermedi. Biraz sonra tekrar dene.") from e
    finally:
        if own:
            await client.aclose()
    if r.status_code != 200:
        body = r.text[:400]
        log.warning("resim üretilemedi %s: %s", r.status_code, body)
        if r.status_code in (401, 403):
            raise DrawError("Cloudflare anahtarı geçersiz görünüyor. Render'daki değerleri kontrol et.")
        if r.status_code == 429 or "neurons" in body.lower():
            raise DrawError("Bugünkü ücretsiz resim hakkı doldu. Yarın tekrar dene.")
        if r.status_code == 400:
            raise DrawError("Resim modeli bu isteği kabul etmedi. Başka türlü anlatmayı dene.")
        raise DrawError("Resim şu an üretilemedi. Biraz sonra tekrar dene.")
    if r.headers.get("content-type", "").startswith("image/"):
        return r.content
    try:
        data = r.json()
        image = (data.get("result") or data)["image"]
        return base64.b64decode(image.split(",", 1)[-1], validate=True)
    except (ValueError, KeyError, TypeError, AttributeError, binascii.Error) as e:
        log.warning("resim cevabı okunamadı: %s", r.text[:200])
        raise DrawError("Resim şu an üretilemedi. Biraz sonra tekrar dene.") from e
