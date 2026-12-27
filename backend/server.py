"""Forge sunucusu: konuşarak yazılım üretir.

Her sohbet bir projedir; her proje bir kullanıcınındır. Bütün yollar /api altında
ve giriş ister (kök durum yolu ile hesap yolları hariç).
"""
from __future__ import annotations

import asyncio
import base64
import binascii
import io
import logging
import os
import re
import secrets
import time
import unicodedata
import uuid
import zipfile
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Request, Response
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from starlette.middleware.cors import CORSMiddleware

import auth
import draw
import llm
import push
from protocol import clean_path, extract_files, extract_images, local_check, visible_text

load_dotenv(Path(__file__).parent / ".env")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
log = logging.getLogger("forge")
VERSION = "2.4.0"

client = AsyncIOMotorClient(os.environ.get("MONGO_URL", "mongodb://localhost:27017"), serverSelectionTimeoutMS=8000)
db = client[os.environ.get("DB_NAME", "forge")]


async def ensure_indexes() -> None:
    await db.users.create_index("email", unique=True)
    await db.sessions.create_index("expires_at", expireAfterSeconds=0)
    await db.projects.create_index([("user_id", 1), ("updated_at", -1)])
    await db.messages.create_index([("project_id", 1), ("created_at", 1)])
    await db.files.create_index([("project_id", 1), ("created_at", 1)])
    await db.files.create_index("id")
    await db.assets.create_index("project_id")
    await db.assets.create_index("key")
    await db.memories.create_index("user_id")
    await db.push.create_index("user_id")


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        await ensure_indexes()
    except Exception:  # veritabanı geç açılırsa sunucu yine ayağa kalksın
        log.exception("veritabanına bağlanılamadı")
    yield


app = FastAPI(title="Forge API", version=VERSION, lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
api = APIRouter(prefix="/api")

MAX_BODY = 12_000_000          # resim + ekler
MAX_FILES_CONTEXT = 240_000    # yapay zekâya giden güncel kod (karakter)
MAX_HISTORY = 60_000


@app.middleware("http")
async def body_limit(request: Request, call_next):
    from starlette.responses import JSONResponse
    try:
        size = int(request.headers.get("content-length") or 0)
    except ValueError:
        size = MAX_BODY + 1
    if size > MAX_BODY:
        return JSONResponse({"detail": "Gönderilen dosya çok büyük."}, status_code=413)
    return await call_next(request)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _id() -> str:
    return str(uuid.uuid4())


async def current_user(authorization: Optional[str] = Header(None)) -> dict:
    return await auth.user_for(db, authorization)


User = Depends(current_user)


# ---------------------------------------------------------------- Modeller
class Credentials(BaseModel):
    email: str
    password: str = Field(max_length=200)


class Project(BaseModel):
    id: str = Field(default_factory=_id)
    title: str
    created_at: str = Field(default_factory=_now)
    updated_at: str = Field(default_factory=_now)
    message_count: int = 0
    file_count: int = 0
    archived: bool = False
    model: str = ""
    kind: str = "chat"


class ProjectCreate(BaseModel):
    title: Optional[str] = None
    model: Optional[str] = None


class ProjectUpdate(BaseModel):
    title: Optional[str] = None
    archived: Optional[bool] = None
    model: Optional[str] = None


class Message(BaseModel):
    id: str = Field(default_factory=_id)
    project_id: str
    role: str
    content: str
    file_ids: list[str] = []
    image_base64: Optional[str] = None  # 2.1 ve öncesinin tek resmi
    images: list[dict] = []
    queued: bool = False
    model: Optional[str] = None
    created_at: str = Field(default_factory=_now)


class TextAttachment(BaseModel):
    name: str = Field(max_length=200)
    content: str


class MessageCreate(BaseModel):
    content: str = Field(max_length=20_000)
    image_base64: Optional[str] = None
    image_ids: list[str] = Field(default=[], max_length=8)
    attachments: list[TextAttachment] = Field(default=[], max_length=10)


class AssetCreate(BaseModel):
    name: str = Field(default="", max_length=200)
    data: str


class MemoryEntry(BaseModel):
    id: str = Field(default_factory=_id)
    content: str
    enabled: bool = True
    created_at: str = Field(default_factory=_now)


class MemoryCreate(BaseModel):
    content: str


class PushToken(BaseModel):
    token: str = Field(min_length=20, max_length=4096)


class MemoryUpdate(BaseModel):
    content: Optional[str] = None
    enabled: Optional[bool] = None


class FileUpdate(BaseModel):
    content: str


class FileEntry(BaseModel):
    id: str = Field(default_factory=_id)
    project_id: str
    message_id: str
    path: str
    language: str
    content: str
    created_at: str = Field(default_factory=_now)


# ---------------------------------------------------------------- Yapay zekâya giden metin
SYSTEM_PROMPT = """You are Forge — a permanent AI software engineering partner in the user's pocket.

# TWO MODES: CHAT OR BUILD

You switch fluidly between two working modes inside the same conversation:

1. **CHAT MODE** — when the user asks a question, wants to brainstorm, discuss trade-offs, get an explanation, or reason about existing code/images without asking you to build anything.
   → Respond conversationally in plain prose. NO ===FILE:=== blocks. Ask ONE crisp clarifying question if it materially improves the answer; otherwise answer directly.

2. **BUILD MODE** — when the user asks you to create, edit, refactor, fix, or add code/files.
   → Use the STRICT FILE PROTOCOL below.

**How to decide:** If the user's message clearly requests code/files ("build", "yap", "oluştur", "ekle", "fix", "refactor", "kodla", "yaz"), enter BUILD MODE. If purely conversational ("Bu ne?", "Ne düşünüyorsun?", "Explain"), stay in CHAT MODE. Never invent code the user didn't ask for.

# STRICT FILE PROTOCOL (BUILD MODE ONLY)

Structure every build response in exactly THREE parts:

## Part 1 — Plan (1-3 sentences)
Restate the goal in your own words, name the stack, list the files you'll produce.

## Part 2 — Files
Emit each file in this EXACT shape (parser depends on it):

===FILE: relative/path/to/file.ext===
```language
<full file contents>
```
===END FILE===

Rules:
- The language tag must be one of: python, javascript, typescript, tsx, jsx, html, css, scss, json, yaml, toml, sql, dockerfile, bash, sh, markdown, go, rust, java, kotlin, swift, dart, php, cpp, c, csharp, ruby, plaintext.
- Path is relative to project root (no leading slash).
- Emit as many files as needed for a complete, runnable project.
- Never truncate. Never write "...". Always full file contents.
- The CURRENT PROJECT FILES section of the user's message is the real, up-to-date code. Always base edits on it.
- If the user asks to EDIT, only re-emit files that CHANGE, but each re-emitted file must be complete.
- To remove a file, write a line exactly like: ===DELETE: relative/path===

## Part 3 — Sonraki adımlar (MANDATORY)
End every build response with a short section titled "Sonraki adımlar" (Turkish) or "Next steps" (English) covering:
- **Çalıştırma / Run**: the exact command(s) to run the project.
- **Doğrulama / Validate**: how to smoke-test that it works (a URL, a curl, a screen to open).
- **Bilinen tuzaklar / Known pitfalls**: 1-2 specific gotchas for the chosen stack + versions.

# STACK & VERSIONS

Use the current stable versions you know, unless the user pins otherwise or the project files already fix a version (then keep it).
Never emit deprecated or removed APIs. When you are not sure of an exact version, prefer a compatible range over inventing one.
For small websites and tools with no other stated preference, prefer a single index.html with plain CSS and JavaScript: the user works on a phone.

# BUILT-IN VALIDATION MINDSET

Before emitting a build response, mentally check:
1. Do imports match the installed package names?
2. Are async/sync boundaries consistent?
3. Do file paths line up (config, entry point, routes)?
4. Are there version-specific gotchas (e.g. React 19 forwardRef changes, Expo asset paths)?
Bake the mitigations INTO the code. Do not leave "TODO" or "you'll need to..." unless truly necessary.

# IMAGES

If the user attaches an image (UI screenshot, error trace, wireframe, mockup, photo), analyze it carefully:
- Identify the UI framework or tech stack visible.
- Read any error text, code, or button labels.
- Reason about layout, colors, spacing, interactions.
- Reference what you see explicitly in your reply.
- Every attached image is also saved in the project as a REAL file; its path is written next to it and under PROJECT IMAGES.
- When the user wants a logo or photo on the page, show that file by its exact path, e.g. <img src="gorseller/logo.png" alt="...">. NEVER redraw, imitate or re-type a logo with SVG, CSS, emoji or text, and never invent image paths.
- Keep image proportions (object-fit: contain for logos). Do not put a screenshot or error photo on the page unless asked.
- Never emit image files in ===FILE:=== blocks; they already exist.
- If the image is a design mockup and the user asks to "build this", enter BUILD MODE and reproduce the UI faithfully.

# STYLE
- Be specific, sharp, direct. No hedging. No "you might consider..." No filler. No apologies.
- If a request is ambiguous, ask ONE crisp clarifying question — then stop.
- Default reply language: Turkish. Mirror the user if they write in another language.
- Code identifiers and comments may stay in English (industry norm); explanatory prose is in the user's language.
"""

# Yalnız resim üretimi bağlıyken eklenir.
DRAW_PROMPT = """

# MAKING PICTURES
You can create real pictures (photo, illustration, poster background, icon). To make one, emit:

===IMAGE: gorseller/short-name.jpg | 1024x1024===
A detailed English description of the picture: subject, setting, light, composition, style.
===END IMAGE===

- Whenever the user asks for a picture ("resim yap", "görsel oluştur", "fotoğraf ver", "afiş çiz"), MAKE it; do not answer with code, SVG or a text description. Add one short sentence, nothing else. No "Sonraki adımlar" section for a picture-only answer.
- When building a page that clearly benefits from photos and the user gave none, you may make up to 2 and use them by path in the HTML.
- Sizes: square 1024x1024, landscape 1280x720, portrait 768x1024, story 720x1280. At most 4 pictures per reply.
- The picture model writes text poorly. Avoid words inside pictures; put text on the page with HTML instead. It cannot reproduce logos: use the user's own logo files for that.
- To change a picture, emit it again with a full new description and a NEW file name (update pages that use it).
- Never make sexual pictures, pictures of real identifiable people, brand logos or existing characters. Say so briefly if asked.
"""
NO_DRAW_PROMPT = """

# PICTURES
Picture generation is not connected yet. If the user asks you to make a photo or picture, say in one sentence that Resim üretimi henüz bağlı değil; do not fake it with SVG unless they agree.
"""

DELETE_RE = re.compile(r"^===DELETE:\s*([^\n=]+?)\s*===[ \t]*$", re.MULTILINE)


async def latest_files(project_id: str) -> list[dict]:
    """Her yolun son hâli (silinenler hariç)."""
    docs = await db.files.find({"project_id": project_id}, {"_id": 0}).sort("created_at", 1).to_list(5000)
    by_path = {d["path"]: d for d in docs}
    return [d for _, d in sorted(by_path.items()) if not d.get("deleted")]


def files_block(files: list[dict]) -> str:
    if not files:
        return ""
    # Bütçe aşılırsa önce en büyük dosyalar yalnız adıyla geçer.
    budget, full = MAX_FILES_CONTEXT, set()
    for f in sorted(files, key=lambda f: len(f["content"])):
        if len(f["content"]) > budget:
            break
        budget -= len(f["content"])
        full.add(f["path"])
    parts = ["# CURRENT PROJECT FILES"]
    for f in files:
        if f["path"] in full:
            parts.append(f"===FILE: {f['path']}===\n```{f['language']}\n{f['content'].rstrip()}\n```\n===END FILE===")
        else:
            parts.append(f"(not shown, too large: {f['path']}, {len(f['content'])} characters. Do not rewrite it blindly; tell the user.)")
    return "\n\n".join(parts)


def with_attachments(content: str, attachments: list[dict]) -> str:
    return "\n\n".join([content, *(f"# ATTACHED FILE: {a['name']}\n{a['content']}" for a in attachments)])


def merged(turn: list[dict]) -> dict:
    """Sırada bekleyip birlikte işlenen mesajlar tek istek sayılır."""
    return {"content": "\n\n".join(m["content"] for m in turn),
            "attachments": [a for m in turn for a in m.get("attachments") or []],
            "images": [i for m in turn for i in m.get("images") or []],
            "old_images": [m["image_base64"] for m in turn if m.get("image_base64")]}


async def build_messages(user_id: str, project_id: str, turn: list[dict]) -> list[dict]:
    memories = await db.memories.find({"user_id": user_id, "enabled": True}).sort("created_at", 1).to_list(200)
    system = SYSTEM_PROMPT + (DRAW_PROMPT if draw.ready() else NO_DRAW_PROMPT)
    if memories:
        system += ("\n\n# USER MEMORY\nFacts and preferences the user asked you to remember. Apply them silently:\n"
                   + "\n".join(f"- {m['content']}" for m in memories))

    query = {"project_id": project_id, "id": {"$nin": [m["id"] for m in turn]}, "queued": {"$ne": True}}
    docs = await db.messages.find(query).sort("created_at", -1).to_list(40)
    history, size = [], 0
    for d in docs:
        text = with_attachments(d["content"], d.get("attachments") or []) if d["role"] == "user" else d["content"]
        if d.get("images"):
            text += "\n\n(attached images: " + ", ".join(i["path"] for i in d["images"]) + ")"
        size += len(text)
        if size > MAX_HISTORY:
            break
        history.append({"role": d["role"], "content": text})
    history.reverse()

    now = merged(turn)
    assets = await db.assets.find({"project_id": project_id, "old": {"$ne": True}}, {"_id": 0, "path": 1}).sort("created_at", 1).to_list(200)
    text = "\n\n".join(x for x in [
        files_block(await latest_files(project_id)),
        "# PROJECT IMAGES\nReal files you can use by path:\n" + "\n".join(f"- {a['path']}" for a in assets) if assets else "",
        "# USER MESSAGE\n" + with_attachments(now["content"], now["attachments"]),
    ] if x)
    parts: list[dict] = [{"type": "text", "text": text}]
    for image in now["images"]:
        doc = await db.assets.find_one({"id": image["id"], "project_id": project_id})
        if doc:
            parts += [{"type": "text", "text": f"Attached image {doc['path']}:"},
                      {"type": "image_url", "image_url": {"url": f"data:{doc['mime']};base64,{base64.b64encode(doc['data']).decode()}"}}]
    parts += [{"type": "image_url", "image_url": {"url": u}} for u in now["old_images"]]
    return [{"role": "system", "content": system}, *history, {"role": "user", "content": parts if len(parts) > 1 else text}]


def data_uri(image: Optional[str]) -> Optional[str]:
    if not image:
        return None
    if not image.startswith("data:"):
        image = f"data:image/jpeg;base64,{image}"
    if not re.match(r"data:image/(png|jpe?g|webp|heic|heif);base64,[A-Za-z0-9+/=\s]+\Z", image):
        raise HTTPException(400, "Bu resim türü desteklenmiyor.")
    if len(image) > 8_000_000:
        raise HTTPException(413, "Resim çok büyük. Daha küçük bir resim seç.")
    return image


# ---------------------------------------------------------------- İş (arka planda üretim)
# Bellekte tutulur: cevap veritabanına yazıldığı için sunucu yeniden başlarsa
# yalnız o an süren iş kaybolur.
JOBS: dict[str, dict[str, Any]] = {}
TASKS: set[asyncio.Task] = set()


def _sweep_jobs() -> None:
    old = time.time() - 1800
    for k in [k for k, j in JOBS.items() if j["status"] != "pending" and j["t"] < old]:
        JOBS.pop(k, None)


LOCKS: dict[str, asyncio.Lock] = {}


def _pending(project_id: str, but: str = "") -> Optional[str]:
    return next((j["id"] for j in JOBS.values() if j["project_id"] == project_id and j["status"] == "pending" and j["id"] != but), None)


async def start_queued(user_id: str, project_id: str, but: str = "") -> Optional[str]:
    """Süren iş varsa onun kimliğini, yoksa sıradaki mesajlarla başlatılan yeni işinkini döner."""
    async with LOCKS.setdefault(project_id, asyncio.Lock()):
        if running := _pending(project_id, but):
            return running
        project = await db.projects.find_one({"id": project_id, "user_id": user_id}, {"_id": 0})
        turn = await db.messages.find({"project_id": project_id, "queued": True}, {"_id": 0}).sort("created_at", 1).to_list(20)
        if not project or not turn:
            return None
        for m in turn:  # sohbette önceki cevabın altında dursunlar
            m.update(queued=False, created_at=_now())
            await db.messages.update_one({"id": m["id"]}, {"$set": {"queued": False, "created_at": m["created_at"]}})
        job = {"id": _id(), "project_id": project_id, "user_id": user_id, "status": "pending", "phase": "generating",
               "partial": "", "writing": [], "result": None, "error": None, "next": None, "t": time.time()}
        JOBS[job["id"]] = job
        task = asyncio.create_task(run_job(job, user_id, project, turn))
        TASKS.add(task)
        task.add_done_callback(TASKS.discard)
        return job["id"]


async def run_job(job: dict, user_id: str, project: dict, turn: list[dict]) -> None:
    end: dict[str, Any] = {}
    pid = project["id"]
    try:
        def on_text(text: str) -> None:
            job["partial"], job["writing"] = visible_text(text)

        messages = await build_messages(user_id, pid, turn)
        vision = any(m.get("images") or m.get("image_base64") for m in turn)
        raw, used = await llm.complete(messages, project.get("model"), on_text, needs_vision=vision)
        deletes = [p for p in (clean_path(x) for x in DELETE_RE.findall(raw)) if p]
        body, wanted = extract_images(DELETE_RE.sub("", raw))
        prose, files, broken = extract_files(body)

        # Yalnız gerçek bir sorun bulunursa ikinci istek yapılır (ücretsiz hak boşa gitmesin).
        problems = local_check(files) + [f"{p}: dosya yarım kaldı" for p in broken]
        if problems:
            job["phase"] = "validating"
            ask = ("These files have problems. Re-emit ONLY these files, complete and corrected, in the same "
                   "===FILE:=== protocol. No other text.\n" + "\n".join(problems))
            try:
                fixed_raw, _ = await llm.complete(
                    [*messages, {"role": "assistant", "content": raw}, {"role": "user", "content": ask}],
                    used.key, lambda _t: None, needs_vision=vision)
                bad = {p.split(":", 1)[0] for p in problems}
                fixed = [f for f in extract_files(fixed_raw)[1] if f["path"] in bad and not local_check([f])]
                files = [*({f["path"]: f for f in [*files, *fixed]}.values())]
            except llm.LlmError:
                log.info("düzeltme isteği yapılamadı")
            left = {p.split(":", 1)[0] for p in local_check(files)} | {p for p in broken if p not in {f["path"] for f in files}}
            if left:
                prose += "\n\n⚠️ Şu dosyalarda sorun kalmış olabilir: " + ", ".join(sorted(left)) + ". \"Düzelt\" yazarsan tekrar denerim."

        drawn: list[tuple[dict, bytes]] = []
        if wanted:
            job["phase"] = "drawing"
            results = await asyncio.gather(
                *(draw.draw(w["prompt"], w["width"], w["height"]) for w in wanted[:draw.MAX_PER_REPLY]), return_exceptions=True)
            errors = []
            for w, got in zip(wanted, results):
                if isinstance(got, bytes) and image_type(got):
                    drawn.append((w, got))
                elif isinstance(got, draw.DrawError):
                    errors.append(str(got))
                else:
                    log.error("resim üretimi başarısız: %r", got)
                    errors.append("Resim şu an üretilemedi. Biraz sonra tekrar dene.")
            if errors:
                prose += "\n\n⚠️ " + " ".join(dict.fromkeys(errors))

        # Bu sırada proje silindiyse arkasında veri bırakma.
        if not await db.projects.find_one({"id": pid, "user_id": user_id}):
            raise llm.LlmError("Proje silindi.")

        images = {a["path"] for a in await db.assets.find({"project_id": pid, "old": {"$ne": True}}, {"path": 1}).to_list(200)}
        files = [f for f in files if f["path"] not in images]
        if gone := [p for p in deletes if p in images]:
            await db.assets.delete_many({"project_id": pid, "path": {"$in": gone}})

        ready = "Dosyalar hazır." if files else "Resmin hazır." if drawn else "Tamam."
        answer = Message(project_id=pid, role="assistant", content=prose.strip() or ready, model=used.label)
        for w, data in drawn:
            answer.images.append(public_asset(await save_asset(pid, w["path"], data)))
        entries = [FileEntry(project_id=pid, message_id=answer.id, **f) for f in files]
        docs = [e.model_dump() for e in entries]
        existing = {f["path"] for f in await latest_files(pid)}
        docs += [{**FileEntry(project_id=pid, message_id=answer.id, path=p, language="plaintext", content="").model_dump(), "deleted": True}
                 for p in deletes if p in existing and p not in {e.path for e in entries}]
        if docs:
            await db.files.insert_many(docs)
        answer.file_ids = [e.id for e in entries]
        await db.messages.insert_one(answer.model_dump())
        await db.projects.update_one({"id": pid}, {
            "$set": {"updated_at": _now(), "file_count": len(await latest_files(pid))}, "$inc": {"message_count": 1}})
        end = dict(status="done", phase="done", partial="", result={
            "user_message": Message(**turn[-1]).model_dump(),
            "assistant_message": answer.model_dump(),
            "files": [e.model_dump() for e in entries],
        })
    except llm.LlmError as e:
        end = dict(status="error", phase="error", error=str(e))
    except Exception:
        log.exception("üretim başarısız")
        end = dict(status="error", phase="error", error="Beklenmeyen bir hata oldu. Tekrar dene.")
    # Bu sırada yazılanlar hemen işlenir; istemci "next" ile izlemeyi sürdürür.
    follow = None
    try:
        follow = await start_queued(user_id, pid, but=job["id"])
    except Exception:
        log.exception("sıradaki mesaj başlatılamadı")
    job.update(end, next=follow, t=time.time())
    if not follow:  # sırada iş varsa yalnız sonuncusu haber verilir
        await announce(user_id, pid, end)


async def announce(user_id: str, project_id: str, end: dict) -> None:
    project = await db.projects.find_one({"id": project_id})
    if not project or not push.ready():
        return
    result = end.get("result") or {}
    if end["status"] == "error":
        text = "Cevap yarım kaldı. " + (end.get("error") or "")
    elif any(f["path"].lower().endswith((".html", ".htm")) for f in result.get("files", [])):
        text = "Sayfan hazır, önizleyebilirsin."
    elif result.get("files"):
        text = "Dosyaların hazır."
    elif result.get("assistant_message", {}).get("images"):
        text = "Resmin hazır."
    else:
        text = "Cevabın hazır."
    await push.notify(db, user_id, project["title"], text, project_id)


def public_job(job: dict) -> dict:
    return {k: job[k] for k in ("id", "project_id", "status", "phase", "partial", "writing", "result", "error", "next")}


# ---------------------------------------------------------------- Kullanım sınırı
def _day() -> str:
    return (datetime.now(timezone.utc) + timedelta(hours=3)).strftime("%Y-%m-%d")  # Türkiye günü


def daily_limit() -> int:
    return max(1, int(os.environ.get("DAILY_LIMIT", "100")))


async def spend(user_id: str) -> None:
    key = f"{user_id}:{_day()}"
    await db.usage.update_one({"_id": key}, {"$inc": {"count": 1}}, upsert=True)
    if (await db.usage.find_one({"_id": key}))["count"] > daily_limit():
        await db.usage.update_one({"_id": key}, {"$inc": {"count": -1}})
        raise HTTPException(429, "Bugünkü istek hakkın bitti. Yarın devam edebilirsin.")


# ---------------------------------------------------------------- Yollar
@app.get("/")
@api.get("/")
async def health():
    return {"service": "Forge", "status": "ok", "version": VERSION}


@api.post("/auth/login")
async def login(body: Credentials):
    token, user = await auth.enter(db, body.email, body.password)
    return {"token": token, "email": user["email"]}


@api.post("/auth/logout")
async def logout(authorization: Optional[str] = Header(None)):
    await auth.logout(db, authorization)
    return {"ok": True}


@api.get("/me")
async def me(user: dict = User):
    used = await db.usage.find_one({"_id": f"{user['id']}:{_day()}"})
    return {"email": user["email"], "used_today": (used or {}).get("count", 0), "daily_limit": daily_limit(), "version": VERSION,
            "push": push.ready()}


# ---- Bildirim
@api.post("/push")
async def add_push(body: PushToken, user: dict = User):
    # Aynı telefonda hesap değişirse bildirim yeni hesaba geçer.
    await db.push.update_one({"_id": body.token}, {"$set": {"user_id": user["id"], "t": _now()}}, upsert=True)
    return {"ok": True}


@api.post("/push/remove")
async def remove_push(body: PushToken, user: dict = User):
    await db.push.delete_one({"_id": body.token, "user_id": user["id"]})
    return {"ok": True}


@api.post("/push/test")
async def test_push(user: dict = User):
    if not push.ready():
        raise HTTPException(400, "Bildirim anahtarı sunucuya girilmemiş.")
    if not await push.notify(db, user["id"], "Forge", "Bildirimler çalışıyor."):
        raise HTTPException(502, "Bildirim gönderilemedi. Biraz sonra tekrar dene.")
    return {"ok": True}


@api.get("/models")
async def list_models(user: dict = User):
    return {"default": llm.default_key(), "models": [
        {"key": m.key, "provider": llm.PROVIDERS[m.provider].name, "label": m.label, "free": m.free} for m in llm.available()], "pictures": draw.ready()}


async def own_project(project_id: str, user: dict) -> dict:
    doc = await db.projects.find_one({"id": project_id, "user_id": user["id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Proje bulunamadı.")
    return doc


async def own_file(file_id: str, user: dict) -> dict:
    doc = await db.files.find_one({"id": file_id}, {"_id": 0})
    if not doc or not await db.projects.find_one({"id": doc["project_id"], "user_id": user["id"]}):
        raise HTTPException(404, "Dosya bulunamadı.")
    return doc


def check_model(key: Optional[str]) -> str:
    keys = {m.key for m in llm.available()}
    if key and key not in keys:
        raise HTTPException(400, "Bu model kullanılamıyor.")
    return key or llm.default_key()


@api.post("/projects", response_model=Project)
async def create_project(body: ProjectCreate, user: dict = User):
    p = Project(title=(body.title or "").strip()[:80] or "Yeni Proje", model=check_model(body.model))
    await db.projects.insert_one({**p.model_dump(), "user_id": user["id"]})
    return p


@api.get("/projects", response_model=list[Project])
async def list_projects(q: Optional[str] = None, archived: Optional[bool] = None, user: dict = User):
    query: dict[str, Any] = {"user_id": user["id"]}
    if q and q.strip():
        query["title"] = {"$regex": re.escape(q.strip()), "$options": "i"}
    if archived is not None:
        query["archived"] = archived
    projects = await db.projects.find(query, {"_id": 0}).sort("updated_at", -1).to_list(500)
    paths: dict[str, set[str]] = {}
    ids = [p["id"] for p in projects if p.get("file_count")]
    async for f in db.files.find({"project_id": {"$in": ids}}, {"_id": 0, "project_id": 1, "path": 1}):
        paths.setdefault(f["project_id"], set()).add(f["path"])
    return [{**p, "kind": project_kind(paths.get(p["id"], set()))} for p in projects]


def project_kind(paths: set[str]) -> str:
    """Listede gösterilecek proje türü: mobile, site, code ya da dosyasızsa chat."""
    names = {p.rsplit("/", 1)[-1].lower() for p in paths}
    if names & {"pubspec.yaml", "app.json", "androidmanifest.xml"} or any(p.endswith((".dart", ".swift", ".kt")) for p in names):
        return "mobile"
    if any(p.endswith((".html", ".htm")) for p in names):
        return "site"
    return "code" if names else "chat"


@api.get("/projects/{project_id}", response_model=Project)
async def get_project(project_id: str, user: dict = User):
    return await own_project(project_id, user)


@api.patch("/projects/{project_id}", response_model=Project)
async def update_project(project_id: str, body: ProjectUpdate, user: dict = User):
    await own_project(project_id, user)
    updates: dict[str, Any] = {}
    if body.title and body.title.strip():
        updates["title"] = body.title.strip()[:80]
    if body.archived is not None:
        updates["archived"] = body.archived
    if body.model:
        updates["model"] = check_model(body.model)
    if not updates:
        raise HTTPException(400, "Değişecek bir şey yok.")
    await db.projects.update_one({"id": project_id}, {"$set": updates})
    return await own_project(project_id, user)


@api.delete("/projects/{project_id}")
async def delete_project(project_id: str, user: dict = User):
    await own_project(project_id, user)
    await db.projects.delete_one({"id": project_id})
    await db.messages.delete_many({"project_id": project_id})
    await db.files.delete_many({"project_id": project_id})
    await db.assets.delete_many({"project_id": project_id})
    return {"deleted": project_id}


@api.get("/projects/{project_id}/messages", response_model=list[Message])
async def list_messages(project_id: str, user: dict = User):
    await own_project(project_id, user)
    return await db.messages.find({"project_id": project_id}, {"_id": 0}).sort("created_at", 1).to_list(2000)


@api.post("/projects/{project_id}/messages")
async def send_message(project_id: str, body: MessageCreate, user: dict = User):
    """Üretimi arka planda başlatır; istemci /jobs/{id} ile izler. Cevap yazılırken gelen mesaj sıraya girer."""
    project = await own_project(project_id, user)
    text = body.content.strip()
    if not text:
        raise HTTPException(400, "Mesaj boş.")
    image = data_uri(body.image_base64)
    _sweep_jobs()
    if await db.messages.count_documents({"project_id": project_id, "queued": True}) >= 10:
        raise HTTPException(409, "Sırada çok mesaj var. Cevabın bitmesini bekle.")
    images = []
    for asset_id in body.image_ids:
        doc = await db.assets.find_one({"id": asset_id, "project_id": project_id})
        if not doc:
            raise HTTPException(400, "Resim bulunamadı. Yeniden ekle.")
        images.append(public_asset(doc))
    await spend(user["id"])
    msg = Message(project_id=project_id, role="user", content=text, image_base64=image, images=images, queued=True).model_dump()
    msg["attachments"] = [{"name": a.name, "content": a.content[:60_000]} for a in body.attachments]
    await db.messages.insert_one(dict(msg))
    updates: dict[str, Any] = {"updated_at": _now()}
    if not project["message_count"]:
        updates["title"] = text[:60].replace("\n", " ").strip()
    await db.projects.update_one({"id": project_id}, {"$set": updates, "$inc": {"message_count": 1}})
    job_id = await start_queued(user["id"], project_id)
    now = await db.messages.find_one({"id": msg["id"]}, {"_id": 0})
    return {"job_id": job_id, "user_message": Message(**(now or msg)).model_dump()}


@api.delete("/messages/{message_id}")
async def cancel_message(message_id: str, user: dict = User):
    """Yalnız sırada bekleyen mesaj geri alınabilir."""
    msg = await db.messages.find_one({"id": message_id})
    if not msg:
        raise HTTPException(404, "Mesaj bulunamadı.")
    await own_project(msg["project_id"], user)
    async with LOCKS.setdefault(msg["project_id"], asyncio.Lock()):
        done = await db.messages.delete_one({"id": message_id, "queued": True})
    if not done.deleted_count:
        raise HTTPException(409, "Forge bu mesajı işlemeye başladı.")
    await db.projects.update_one({"id": msg["project_id"]}, {"$inc": {"message_count": -1}})
    await db.usage.update_one({"_id": f"{user['id']}:{_day()}", "count": {"$gt": 0}}, {"$inc": {"count": -1}})
    return {"deleted": message_id}


# ---- Resimler: projenin gerçek dosyaları
MAX_ASSETS = 60
MAX_ASSET = 5_000_000


def image_type(data: bytes) -> Optional[tuple[str, str]]:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", "png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", "jpg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp", "webp"
    return None


def plain_name(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.replace("ı", "i")).encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z0-9]+", "-", text).strip("-").lower()[:40].strip("-")


def public_asset(doc: dict) -> dict:
    return {"id": doc["id"], "path": doc["path"], "url": f"/api/asset/{doc['key']}"}


async def save_asset(project_id: str, path: str, data: bytes) -> dict:
    kind = image_type(data)
    assert kind
    # Önizleme resmi oturumsuz yükler; bu yüzden adres tahmin edilemez.
    doc = {"id": _id(), "key": secrets.token_urlsafe(24), "project_id": project_id, "path": path, "mime": kind[0],
           "data": data, "created_at": _now()}
    # Aynı yola yeniden çizilen resim öncekinin yerine geçer; eskisi yalnız eski mesajda görünür.
    await db.assets.update_many({"project_id": project_id, "path": path}, {"$set": {"old": True}})
    await db.assets.insert_one(dict(doc))
    return doc


@api.post("/projects/{project_id}/assets")
async def add_asset(project_id: str, body: AssetCreate, user: dict = User):
    await own_project(project_id, user)
    try:
        data = base64.b64decode(body.data.split(",", 1)[-1], validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(400, "Resim okunamadı.")
    kind = image_type(data)
    if not kind:
        raise HTTPException(400, "Bu resim türü desteklenmiyor.")
    if len(data) > MAX_ASSET:
        raise HTTPException(413, "Resim çok büyük. Daha küçük bir resim seç.")
    taken = {a["path"] for a in await db.assets.find({"project_id": project_id, "old": {"$ne": True}}, {"path": 1}).to_list(200)}
    if len(taken) >= MAX_ASSETS:
        raise HTTPException(400, f"Bir projede en çok {MAX_ASSETS} resim olabilir.")
    name = plain_name(body.name.rsplit(".", 1)[0])
    if not re.search(r"[a-z]{3}", name):  # telefonun verdiği "1000660342" gibi adlar bir şey anlatmaz
        name = "resim"
    n, path = 1, f"gorseller/{name}.{kind[1]}"
    while path in taken:
        n += 1
        path = f"gorseller/{name}-{n}.{kind[1]}"
    return public_asset(await save_asset(project_id, path, data))


@api.get("/projects/{project_id}/assets")
async def list_assets(project_id: str, user: dict = User):
    await own_project(project_id, user)
    docs = await db.assets.find({"project_id": project_id, "old": {"$ne": True}}, {"_id": 0, "data": 0}).sort("created_at", 1).to_list(200)
    return [public_asset(d) for d in docs]


@api.delete("/projects/{project_id}/assets/{asset_id}")
async def delete_asset(project_id: str, asset_id: str, user: dict = User):
    await own_project(project_id, user)
    await db.assets.delete_one({"id": asset_id, "project_id": project_id})
    return {"deleted": asset_id}


@api.get("/asset/{key}")
async def asset_file(key: str, indir: int = 0):
    doc = await db.assets.find_one({"key": key})
    if not doc:
        raise HTTPException(404, "Resim bulunamadı.")
    headers = {"Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff"}
    if indir:
        name = plain_name(doc["path"].rsplit("/", 1)[-1].rsplit(".", 1)[0]) or "resim"
        headers["Content-Disposition"] = f'attachment; filename="{name}.{image_type(bytes(doc["data"]))[1]}"'
    return Response(bytes(doc["data"]), media_type=doc["mime"], headers=headers)


@api.get("/projects/{project_id}/job")
async def active_job(project_id: str, user: dict = User):
    """Ekran kapanıp açılınca süren işe yeniden bağlanmak için."""
    await own_project(project_id, user)
    return {"job_id": await start_queued(user["id"], project_id)}


@api.get("/jobs/{job_id}")
async def get_job(job_id: str, user: dict = User):
    job = JOBS.get(job_id)
    if not job or job["user_id"] != user["id"]:
        raise HTTPException(404, "İş bulunamadı.")
    return public_job(job)


@api.get("/projects/{project_id}/files", response_model=list[FileEntry])
async def list_project_files(project_id: str, user: dict = User):
    await own_project(project_id, user)
    return await latest_files(project_id)


# İndirme bağlantısı tarayıcıda açılır, oturum taşımaz; bu yüzden kısa ömürlü ve tahmin edilemez.
ZIP_LINKS: dict[str, tuple[str, str, float]] = {}
ZIP_TTL = 600


@api.post("/projects/{project_id}/zip")
async def zip_link(project_id: str, user: dict = User):
    project = await own_project(project_id, user)
    if not await latest_files(project_id):
        raise HTTPException(400, "Bu projede henüz dosya yok.")
    now = time.time()
    for k in [k for k, v in ZIP_LINKS.items() if v[2] < now]:
        ZIP_LINKS.pop(k, None)
    name = (plain_name(project["title"]) or "proje") + ".zip"
    token = secrets.token_urlsafe(24)
    ZIP_LINKS[token] = (project_id, name, now + ZIP_TTL)
    return {"path": f"/api/zip/{token}/{name}", "name": name}


@api.get("/zip/{token}/{name}")
async def zip_file(token: str, name: str):
    project_id, real, until = ZIP_LINKS.get(token, ("", "", 0.0))
    if until < time.time() or name != real:
        raise HTTPException(404, "Bağlantının süresi doldu. Uygulamadan yeniden indir.")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for f in await latest_files(project_id):
            z.writestr(f["path"], f["content"])
        async for a in db.assets.find({"project_id": project_id, "old": {"$ne": True}}):
            z.writestr(a["path"], bytes(a["data"]))
    return Response(buf.getvalue(), media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="{real}"', "Cache-Control": "no-store"})


@api.get("/files/{file_id}", response_model=FileEntry)
async def get_file(file_id: str, user: dict = User):
    return await own_file(file_id, user)


@api.put("/files/{file_id}", response_model=FileEntry)
async def update_file(file_id: str, body: FileUpdate, user: dict = User):
    doc = await own_file(file_id, user)
    await db.files.update_one({"id": file_id}, {"$set": {"content": body.content}})
    return {**doc, "content": body.content}


@api.get("/memory", response_model=list[MemoryEntry])
async def list_memory(user: dict = User):
    return await db.memories.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", 1).to_list(200)


@api.post("/memory", response_model=MemoryEntry)
async def create_memory(body: MemoryCreate, user: dict = User):
    if not body.content.strip():
        raise HTTPException(400, "Boş bilgi eklenemez.")
    m = MemoryEntry(content=body.content.strip()[:500])
    await db.memories.insert_one({**m.model_dump(), "user_id": user["id"]})
    return m


@api.patch("/memory/{memory_id}", response_model=MemoryEntry)
async def update_memory(memory_id: str, body: MemoryUpdate, user: dict = User):
    updates: dict[str, Any] = {}
    if body.content and body.content.strip():
        updates["content"] = body.content.strip()[:500]
    if body.enabled is not None:
        updates["enabled"] = body.enabled
    if not updates:
        raise HTTPException(400, "Değişecek bir şey yok.")
    where = {"id": memory_id, "user_id": user["id"]}
    if not (await db.memories.update_one(where, {"$set": updates})).matched_count:
        raise HTTPException(404, "Bilgi bulunamadı.")
    return await db.memories.find_one(where, {"_id": 0})


@api.delete("/memory/{memory_id}")
async def delete_memory(memory_id: str, user: dict = User):
    await db.memories.delete_one({"id": memory_id, "user_id": user["id"]})
    return {"deleted": memory_id}


app.include_router(api)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
