"""Telefona bildirim: Firebase Cloud Messaging (HTTP v1).

FIREBASE_SERVICE_ACCOUNT gizlidir ve yalnız sunucuda durur. Bildirim gönderilemezse üretim etkilenmez.
"""
from __future__ import annotations

import base64
import json
import logging
import os
import time

import httpx
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding

log = logging.getLogger("forge.push")

TOKEN_URL = "https://oauth2.googleapis.com/token"
SCOPE = "https://www.googleapis.com/auth/firebase.messaging"
_access: dict[str, tuple[str, float]] = {}


def _account() -> dict | None:
    raw = os.environ.get("FIREBASE_SERVICE_ACCOUNT", "").strip()
    if not raw:
        return None
    try:
        data = json.loads(raw)
        if all(data.get(k) for k in ("project_id", "client_email", "private_key")):
            return data
    except ValueError:
        pass
    log.error("FIREBASE_SERVICE_ACCOUNT okunamadı: dosyanın tamamı yapıştırılmamış olabilir")
    return None


def ready() -> bool:
    return _account() is not None


def _b64(data: bytes) -> bytes:
    return base64.urlsafe_b64encode(data).rstrip(b"=")


async def _token(client: httpx.AsyncClient, account: dict) -> str:
    email = account["client_email"]
    cached = _access.get(email)
    if cached and cached[1] > time.time():
        return cached[0]
    now = int(time.time())
    head = _b64(json.dumps({"alg": "RS256", "typ": "JWT"}).encode())
    claims = _b64(json.dumps({"iss": email, "scope": SCOPE, "aud": TOKEN_URL, "iat": now, "exp": now + 3600}).encode())
    key = serialization.load_pem_private_key(account["private_key"].encode(), password=None)
    sign = _b64(key.sign(head + b"." + claims, padding.PKCS1v15(), hashes.SHA256()))
    r = await client.post(TOKEN_URL, data={"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                                           "assertion": b".".join([head, claims, sign]).decode()})
    r.raise_for_status()
    body = r.json()
    _access[email] = (body["access_token"], time.time() + int(body.get("expires_in", 3600)) - 120)
    return body["access_token"]


async def notify(db, user_id: str, title: str, body: str, project_id: str = "") -> int:
    """Kullanıcının bütün telefonlarına gönderir; ulaşan sayısını döner. Hata fırlatmaz."""
    account = _account()
    if not account:
        return 0
    devices = await db.push.find({"user_id": user_id}).to_list(20)
    if not devices:
        return 0
    sent = 0
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            access = await _token(client, account)
            for d in devices:
                message = {
                    "token": d["_id"],
                    "notification": {"title": title[:80], "body": body[:180]},
                    "data": {"project_id": project_id},
                    "android": {"priority": "HIGH", "notification": {"channel_id": "cevap", "tag": project_id or "forge"}},
                }
                r = await client.post(f"https://fcm.googleapis.com/v1/projects/{account['project_id']}/messages:send",
                                      headers={"Authorization": f"Bearer {access}"}, json={"message": message})
                if r.status_code == 200:
                    sent += 1
                elif r.status_code == 404 or "UNREGISTERED" in r.text:
                    await db.push.delete_one({"_id": d["_id"]})  # uygulama silinmiş
                else:
                    log.warning("bildirim gitmedi %s: %s", r.status_code, r.text[:300])
    except Exception as e:  # anahtar bozuk, internet yok...
        log.warning("bildirim gönderilemedi: %s", type(e).__name__)
    return sent
