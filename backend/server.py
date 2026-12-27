"""Forge sunucusu: konuşarak yazılım üretir.

Her sohbet bir projedir; her proje bir kullanıcınındır. Bütün yollar /api altında
ve giriş ister (kök durum yolu ile hesap yolları hariç).
"""
from __future__ import annotations

import asyncio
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
import llm
from protocol import clean_path, extract_files, local_check, visible_text

load_dotenv(Path(__file__).parent / ".env")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
log = logging.getLogger("forge")
VERSION = "2.1.0"

client = AsyncIOMotorClient(os.environ.get("MONGO_URL", "mongodb://localhost:27017"), serverSelectionTimeoutMS=8000)
db = client[os.environ.get("DB_NAME", "forge")]


async def ensure_indexes() -> None:
    await db.users.create_index("email", unique=True)
    await db.sessions.create_index("expires_at", expireAfterSeconds=0)
    await db.projects.create_index([("user_id", 1), ("updated_at", -1)])
    await db.messages.create_index([("project_id", 1), ("created_at", 1)])
    await db.files.create_index([("project_id", 1), ("created_at", 1)])
    await db.files.create_index("id")
    await db.memories.create_index("user_id")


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
    image_base64: Optional[str] = None
    model: Optional[str] = None
    created_at: str = Field(default_factory=_now)


class TextAttachment(BaseModel):
    name: str = Field(max_length=200)
    content: str


class MessageCreate(BaseModel):
    content: str = Field(max_length=20_000)
    image_base64: Optional[str] = None
    attachments: list[TextAttachment] = Field(default=[], max_length=10)


class MemoryEntry(BaseModel):
    id: str = Field(default_factory=_id)
    content: str
    enabled: bool = True
    created_at: str = Field(default_factory=_now)


class MemoryCreate(BaseModel):
    content: str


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
- If the image is a design mockup and the user asks to "build this", enter BUILD MODE and reproduce the UI faithfully.

# STYLE
- Be specific, sharp, direct. No hedging. No "you might consider..." No filler. No apologies.
- If a request is ambiguous, ask ONE crisp clarifying question — then stop.
- Default reply language: Turkish. Mirror the user if they write in another language.
- Code identifiers and comments may stay in English (industry norm); explanatory prose is in the user's language.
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


async def build_messages(user_id: str, project_id: str, user_msg: dict) -> list[dict]:
    memories = await db.memories.find({"user_id": user_id, "enabled": True}).sort("created_at", 1).to_list(200)
    system = SYSTEM_PROMPT
    if memories:
        system += ("\n\n# USER MEMORY\nFacts and preferences the user asked you to remember. Apply them silently:\n"
                   + "\n".join(f"- {m['content']}" for m in memories))

    docs = await db.messages.find({"project_id": project_id, "id": {"$ne": user_msg["id"]}}).sort("created_at", -1).to_list(40)
    history, size = [], 0
    for d in docs:
        text = with_attachments(d["content"], d.get("attachments") or []) if d["role"] == "user" else d["content"]
        size += len(text)
        if size > MAX_HISTORY:
            break
        history.append({"role": d["role"], "content": text})
    history.reverse()

    text = "\n\n".join(x for x in [
        files_block(await latest_files(project_id)),
        "# USER MESSAGE\n" + with_attachments(user_msg["content"], user_msg.get("attachments") or []),
    ] if x)
    content: Any = text
    if user_msg.get("image_base64"):
        content = [{"type": "text", "text": text}, {"type": "image_url", "image_url": {"url": user_msg["image_base64"]}}]
    return [{"role": "system", "content": system}, *history, {"role": "user", "content": content}]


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


async def run_job(job: dict, user_id: str, project: dict, user_msg: dict) -> None:
    pid = project["id"]
    try:
        def on_text(text: str) -> None:
            job["partial"], job["writing"] = visible_text(text)

        messages = await build_messages(user_id, pid, user_msg)
        vision = bool(user_msg.get("image_base64"))
        raw, used = await llm.complete(messages, project.get("model"), on_text, needs_vision=vision)
        deletes = [p for p in (clean_path(x) for x in DELETE_RE.findall(raw)) if p]
        prose, files, broken = extract_files(DELETE_RE.sub("", raw))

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

        # Bu sırada proje silindiyse arkasında veri bırakma.
        if not await db.projects.find_one({"id": pid, "user_id": user_id}):
            raise llm.LlmError("Proje silindi.")

        answer = Message(project_id=pid, role="assistant", content=prose.strip() or "Dosyalar hazır.", model=used.label)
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
        job.update(status="done", phase="done", partial="", result={
            "user_message": Message(**user_msg).model_dump(),
            "assistant_message": answer.model_dump(),
            "files": [e.model_dump() for e in entries],
        })
    except llm.LlmError as e:
        job.update(status="error", phase="error", error=str(e))
    except Exception:
        log.exception("üretim başarısız")
        job.update(status="error", phase="error", error="Beklenmeyen bir hata oldu. Tekrar dene.")
    finally:
        job["t"] = time.time()


def public_job(job: dict) -> dict:
    return {k: job[k] for k in ("id", "project_id", "status", "phase", "partial", "writing", "result", "error")}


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
    return {"email": user["email"], "used_today": (used or {}).get("count", 0), "daily_limit": daily_limit(), "version": VERSION}


@api.get("/models")
async def list_models(user: dict = User):
    return {"default": llm.default_key(), "models": [
        {"key": m.key, "provider": llm.PROVIDERS[m.provider].name, "label": m.label, "free": m.free} for m in llm.available()]}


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
    return {"deleted": project_id}


@api.get("/projects/{project_id}/messages", response_model=list[Message])
async def list_messages(project_id: str, user: dict = User):
    await own_project(project_id, user)
    return await db.messages.find({"project_id": project_id}, {"_id": 0}).sort("created_at", 1).to_list(2000)


@api.post("/projects/{project_id}/messages")
async def send_message(project_id: str, body: MessageCreate, user: dict = User):
    """Üretimi arka planda başlatır; istemci /jobs/{id} ile izler."""
    project = await own_project(project_id, user)
    text = body.content.strip()
    if not text:
        raise HTTPException(400, "Mesaj boş.")
    image = data_uri(body.image_base64)
    _sweep_jobs()
    if any(j["project_id"] == project_id and j["status"] == "pending" for j in JOBS.values()):
        raise HTTPException(409, "Bu projede bir cevap zaten yazılıyor.")
    job = {"id": _id(), "project_id": project_id, "user_id": user["id"], "status": "pending", "phase": "generating",
           "partial": "", "writing": [], "result": None, "error": None, "t": time.time()}
    JOBS[job["id"]] = job
    try:
        await spend(user["id"])
        msg = Message(project_id=project_id, role="user", content=text, image_base64=image).model_dump()
        msg["attachments"] = [{"name": a.name, "content": a.content[:60_000]} for a in body.attachments]
        await db.messages.insert_one(dict(msg))
        updates: dict[str, Any] = {"updated_at": _now()}
        if not project["message_count"]:
            updates["title"] = text[:60].replace("\n", " ").strip()
        await db.projects.update_one({"id": project_id}, {"$set": updates, "$inc": {"message_count": 1}})
    except BaseException:
        JOBS.pop(job["id"], None)
        raise
    task = asyncio.create_task(run_job(job, user["id"], project, msg))
    TASKS.add(task)
    task.add_done_callback(TASKS.discard)
    return {"job_id": job["id"], "user_message": Message(**msg).model_dump()}


@api.get("/projects/{project_id}/job")
async def active_job(project_id: str, user: dict = User):
    """Ekran kapanıp açılınca süren işe yeniden bağlanmak için."""
    await own_project(project_id, user)
    job = next((j for j in JOBS.values() if j["project_id"] == project_id and j["status"] == "pending"), None)
    return {"job_id": job["id"] if job else None}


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
    plain = unicodedata.normalize("NFKD", project["title"].replace("ı", "i")).encode("ascii", "ignore").decode()
    name = (re.sub(r"[^A-Za-z0-9]+", "-", plain).strip("-").lower()[:40].strip("-") or "proje") + ".zip"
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
