"""E-posta + şifre girişi. Şifre ve oturum anahtarı yalnız özet olarak saklanır."""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import time
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException

SESSION_DAYS = 90
_FAILS: dict[str, list[float]] = {}


def _hash(password: str, salt: bytes) -> str:
    return hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1).hex()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"{salt.hex()}:{_hash(password, salt)}"


def check_password(password: str, stored: str) -> bool:
    salt, digest = stored.split(":", 1)
    return hmac.compare_digest(_hash(password, bytes.fromhex(salt)), digest)


_DUMMY = hash_password(secrets.token_hex(8))


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def norm_email(email: str) -> str:
    email = email.strip().lower()
    if len(email) > 200 or email.count("@") != 1 or email.startswith("@") or email.endswith("@"):
        raise HTTPException(400, "Geçerli bir e-posta yaz.")
    return email


def _throttle(key: str) -> None:
    now = time.time()
    recent = [t for t in _FAILS.get(key, []) if now - t < 900]
    _FAILS[key] = recent
    if len(recent) >= 8:
        raise HTTPException(429, "Çok fazla hatalı deneme. 15 dakika sonra tekrar dene.")


def _failed(key: str) -> None:
    if len(_FAILS) > 5000:
        _FAILS.clear()
    _FAILS.setdefault(key, []).append(time.time())


async def _open_session(db, user_id: str) -> str:
    token = secrets.token_urlsafe(32)
    expires = datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS)
    await db.sessions.insert_one({"_id": _digest(token), "user_id": user_id, "expires_at": expires})
    return token


async def register(db, email: str, password: str, code: str) -> tuple[str, dict]:
    email = norm_email(email)
    _throttle(f"kod:{email}")
    allowed = {e.strip().lower() for e in os.environ.get("ALLOWED_EMAILS", "").split(",") if e.strip()}
    expected = os.environ.get("SIGNUP_CODE", "").strip()
    # Kod ya da izin listesi girilmemişse kayıt kapalıdır (açık kapı bırakılmaz).
    if not expected or email not in allowed or not hmac.compare_digest(code.strip().encode(), expected.encode()):
        _failed(f"kod:{email}")
        raise HTTPException(403, "Bu e-posta ya da kayıt kodu ile hesap açılamıyor.")
    if len(password) < 8:
        raise HTTPException(400, "Şifre en az 8 karakter olmalı.")
    if await db.users.find_one({"email": email}):
        raise HTTPException(409, "Bu e-posta ile hesap zaten var. Giriş yap.")
    user = {"id": str(uuid.uuid4()), "email": email, "password": hash_password(password),
            "created_at": datetime.now(timezone.utc).isoformat()}
    await db.users.insert_one(dict(user))
    return await _open_session(db, user["id"]), user


async def login(db, email: str, password: str) -> tuple[str, dict]:
    email = norm_email(email)
    _throttle(email)
    user = await db.users.find_one({"email": email})
    ok = check_password(password, user["password"] if user else _DUMMY)
    if not user or not ok:
        _failed(email)
        raise HTTPException(401, "E-posta ya da şifre yanlış.")
    _FAILS.pop(email, None)
    return await _open_session(db, user["id"]), user


async def user_for(db, authorization: str | None) -> dict:
    token = (authorization or "").removeprefix("Bearer ").strip()
    session = await db.sessions.find_one({"_id": _digest(token)}) if token else None
    if session:
        expires = session["expires_at"]
        if expires.tzinfo is None:
            expires = expires.replace(tzinfo=timezone.utc)
        if expires > datetime.now(timezone.utc):
            user = await db.users.find_one({"id": session["user_id"]}, {"_id": 0, "password": 0})
            if user:
                return user
    raise HTTPException(401, "Oturum kapalı. Tekrar giriş yap.")


async def logout(db, authorization: str | None) -> None:
    token = (authorization or "").removeprefix("Bearer ").strip()
    if token:
        await db.sessions.delete_one({"_id": _digest(token)})
