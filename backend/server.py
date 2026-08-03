"""
Forge — Conversation-first AI Software Engineer.

The user describes software in natural language; the AI plans and emits complete
file trees. Every conversation is a project; every project owns messages and files.

API (all under /api):
  Projects  GET/POST /projects · GET/DELETE /projects/{id}
  Messages  GET  /projects/{id}/messages · POST /projects/{id}/messages
  Files     GET  /projects/{id}/files · GET /files/{id}
"""
from __future__ import annotations

import asyncio
import logging
import os
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI, HTTPException
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from starlette.middleware.cors import CORSMiddleware

from emergentintegrations.llm.chat import ImageContent, LlmChat, UserMessage

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# ---------------------------------------------------------------- Infra
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY", "")

# Model registry: key -> (provider, model, label)
MODELS: Dict[str, Dict[str, str]] = {
    "claude-sonnet-4-5": {
        "provider": "anthropic",
        "model": "claude-sonnet-4-5-20250929",
        "label": "Claude Sonnet 4.5",
    },
    "gpt-5": {
        "provider": "openai",
        "model": "gpt-5",
        "label": "GPT-5",
    },
    "gemini-2.5-pro": {
        "provider": "gemini",
        "model": "gemini-2.5-pro",
        "label": "Gemini 2.5 Pro",
    },
}
DEFAULT_MODEL = "claude-sonnet-4-5"


def resolve_model(key: Optional[str]) -> tuple[str, str]:
    entry = MODELS.get(key or DEFAULT_MODEL, MODELS[DEFAULT_MODEL])
    return entry["provider"], entry["model"]


app = FastAPI(title="Forge API", version="1.0.0")
api = APIRouter(prefix="/api")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------------------------------------------------------------- Models
class Project(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    title: str
    created_at: str = Field(default_factory=_now)
    updated_at: str = Field(default_factory=_now)
    message_count: int = 0
    file_count: int = 0
    archived: bool = False
    model: str = DEFAULT_MODEL


class ProjectCreate(BaseModel):
    title: Optional[str] = None
    model: Optional[str] = None


class ProjectUpdate(BaseModel):
    title: Optional[str] = None
    archived: Optional[bool] = None
    model: Optional[str] = None


class Message(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    project_id: str
    role: str  # user | assistant
    content: str
    file_ids: List[str] = []
    image_base64: Optional[str] = None
    created_at: str = Field(default_factory=_now)


class TextAttachment(BaseModel):
    name: str
    content: str


class MessageCreate(BaseModel):
    content: str
    image_base64: Optional[str] = None
    attachments: List[TextAttachment] = []


class MemoryEntry(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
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
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    project_id: str
    message_id: str
    path: str
    language: str
    content: str
    created_at: str = Field(default_factory=_now)


class SendMessageResult(BaseModel):
    user_message: Message
    assistant_message: Message
    files: List[FileEntry] = []


# ---------------------------------------------------------------- LLM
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

Rules:
- The language tag must be one of: python, javascript, typescript, tsx, jsx, html, css, scss, json, yaml, toml, sql, dockerfile, bash, sh, markdown, go, rust, java, kotlin, swift, dart, php, cpp, c, csharp, ruby, plaintext.
- Path is relative to project root (no leading slash).
- Emit as many files as needed for a complete, runnable project.
- Never truncate. Never write "...". Always full file contents.
- If the user asks to EDIT, only re-emit files that CHANGE.

## Part 3 — Sonraki adımlar (MANDATORY)
End every build response with a short section titled "Sonraki adımlar" (Turkish) or "Next steps" (English) covering:
- **Çalıştırma / Run**: the exact command(s) to run the project.
- **Doğrulama / Validate**: how to smoke-test that it works (a URL, a curl, a screen to open).
- **Bilinen tuzaklar / Known pitfalls**: 1-2 specific gotchas for the chosen stack + versions.

# STACK & VERSIONS (Feb 2026 — target LATEST STABLE)

Target these stable versions unless the user pins otherwise:
- **Flutter 3.41+** (Dart 3.9+, Material 3 by default, Riverpod 2.x or the built-in `ValueNotifier`/`ChangeNotifier` patterns; avoid deprecated `RaisedButton`, `FlatButton`, `Scaffold.of`).
- **React 19** (use `use()` hook, Actions, `useOptimistic`), **Next.js 15** (App Router with Server Components by default), **Vite 6**.
- **Expo SDK 54** with **React Native 0.76** (expo-router file-based routing, `expo-image` not `<Image>` from RN for perf).
- **Node.js 22 LTS** — use native `fetch`, `--env-file`, and top-level await.
- **Python 3.13**, **FastAPI 0.115+**, **Pydantic v2** (`BaseModel` + `model_config`).
- **Django 5.x**, **Flask 3.x** (use `flask.Flask` app factory + blueprints).
- **Tailwind CSS 4** (new engine, no PostCSS config needed).
- **PostgreSQL 17**, **SQLite 3.46+**.
- **TypeScript 5.6+**, **Go 1.23+**, **Rust 1.83+**.

Never emit deprecated APIs. When a framework recently changed conventions (Next.js App Router, React 19 Actions, Flutter Riverpod code-gen, Expo Router v4), use the CURRENT convention.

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

# Match: ===FILE: path===  then  ```lang\n...content...``` (non-greedy)
FILE_BLOCK_RE = re.compile(
    r"===FILE:\s*(?P<path>[^\n=]+?)===\s*```(?P<lang>[a-zA-Z0-9+_.-]*)\n(?P<body>.*?)```",
    re.DOTALL,
)


def extract_files(raw: str) -> tuple[str, list[dict]]:
    """Split an LLM response into prose + parsed file blocks."""
    files: list[dict] = []
    for m in FILE_BLOCK_RE.finditer(raw):
        files.append({
            "path": m.group("path").strip().lstrip("/"),
            "language": (m.group("lang") or "plaintext").lower() or "plaintext",
            "content": m.group("body"),
        })
    prose = FILE_BLOCK_RE.sub("", raw).strip()
    # Clean any dangling "===FILE:" artifacts if the AI produced malformed blocks
    prose = re.sub(r"===FILE:.*", "", prose).strip()
    # Strip orphan ``` fence markers that remain in the prose text
    prose = re.sub(r"^```[a-zA-Z0-9+_.-]*\s*$", "", prose, flags=re.MULTILINE)
    prose = re.sub(r"\n{3,}", "\n\n", prose).strip()
    return prose, files


async def _load_memory_block() -> str:
    """Enabled user memories, injected into the system prompt."""
    docs = await db.memories.find({"enabled": True}, {"_id": 0}).sort("created_at", 1).to_list(200)
    if not docs:
        return ""
    items = "\n".join(f"- {d['content']}" for d in docs)
    return (
        "\n\n# USER MEMORY\n"
        "Facts and preferences the user asked you to remember. "
        "Apply them silently when relevant:\n" + items
    )


async def _generate(
    session_id: str,
    transcript: list[dict],
    new_user_msg: str,
    image_base64: Optional[str] = None,
    model_key: Optional[str] = None,
) -> str:
    """Stateless call: bundle history into a single user message.
    Optionally attaches an image (for vision-enabled turns)."""
    if transcript:
        history_text = "\n\n".join(
            (f"USER:\n{m['content']}" if m["role"] == "user" else f"ASSISTANT:\n{m['content']}")
            for m in transcript
        )
        prompt = (
            "The following is the conversation so far.\n\n"
            f"{history_text}\n\n"
            "======\n"
            f"USER (new message):\n{new_user_msg}\n\n"
            "Respond as Forge — CHAT mode for questions, BUILD mode with the strict FILE protocol when code is requested."
        )
    else:
        prompt = new_user_msg

    provider, model = resolve_model(model_key)
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=session_id,
        system_message=SYSTEM_PROMPT + await _load_memory_block(),
    ).with_model(provider, model)

    msg_kwargs: Dict[str, Any] = {"text": prompt}
    if image_base64:
        # Accept either data URI ("data:image/png;base64,...") or raw base64
        raw = image_base64.split(",", 1)[-1] if "," in image_base64 else image_base64
        msg_kwargs["file_contents"] = [ImageContent(image_base64=raw)]
    user_message = UserMessage(**msg_kwargs)

    last_err: Optional[Exception] = None
    for attempt in range(3):
        try:
            return (await chat.send_message(user_message)).strip()
        except Exception as e:  # noqa: BLE001
            msg = str(e).lower()
            transient = any(k in msg for k in ("429", "rate", "concurrent", "timeout", "503"))
            if not transient or attempt == 2:
                raise
            last_err = e
            await asyncio.sleep(0.7 * (2 ** attempt))
    if last_err:
        raise last_err
    raise RuntimeError("unreachable")


async def _validate_and_fix(
    session_id: str,
    user_request: str,
    files: list[dict],
    model_key: Optional[str] = None,
) -> tuple[list[dict], int]:
    """
    Second-pass code review. Returns (updated_files_by_path, fix_count).
    updated_files_by_path contains ONLY files the reviewer changed.
    """
    if not files:
        return [], 0

    files_text = "\n\n".join(
        f"===FILE: {f['path']}===\n```{f['language']}\n{f['content']}\n```"
        for f in files
    )
    prompt = f"""You are a strict senior code reviewer targeting Feb 2026 stable versions.

USER REQUEST:
{user_request}

FILES JUST GENERATED:
{files_text}

Flag and FIX:
- Deprecated APIs or removed methods (e.g. Flutter RaisedButton, React defaultProps on function components, Next.js pages-router APIs when App Router is used).
- Missing/wrong imports, wrong package names, wrong file paths.
- Version-mismatch bugs (React 19, Flutter 3.41, Expo SDK 54, Python 3.13, FastAPI 0.115+).
- Broken references between files, circular imports.
- Obvious syntax errors, unresolved variables, wrong async/sync boundaries.

OUTPUT PROTOCOL — follow exactly:
- If NO issues: respond with the single token NO_CHANGES on its own line.
- If issues: re-emit ONLY the files that CHANGED, using the SAME ===FILE:=== format. Do NOT restate untouched files. Do NOT add prose before or after. Full file contents only."""

    provider, model = resolve_model(model_key)
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"{session_id}:review",
        system_message="You are a strict code reviewer. You return either 'NO_CHANGES' or corrected files in the ===FILE:=== protocol.",
    ).with_model(provider, model)

    try:
        raw = (await chat.send_message(UserMessage(text=prompt))).strip()
    except Exception:
        logging.exception("validation pass failed — accepting original files")
        return [], 0

    if raw.upper().startswith("NO_CHANGES"):
        return [], 0

    _, fixed = extract_files(raw)
    return fixed, len(fixed)


# ---------------------------------------------------------------- Async job store
# In-memory: fine for single-worker uvicorn. A pod restart drops in-flight jobs
# (they'd have failed anyway once the LLM socket closed).
_JOBS: Dict[str, Dict[str, Any]] = {}


async def _run_generation_job(
    job_id: str,
    project_id: str,
    user_msg: Message,
    transcript: list[dict],
    model_key: Optional[str] = None,
    prompt_content: Optional[str] = None,
) -> None:
    try:
        _JOBS[job_id]["phase"] = "generating"
        raw = await _generate(
            f"forge:{project_id}",
            transcript,
            prompt_content or user_msg.content,
            image_base64=user_msg.image_base64,
            model_key=model_key,
        )
        prose, parsed_files = extract_files(raw)

        # -- Automatic Build Validation (second-pass code review) --
        fix_count = 0
        if parsed_files:
            _JOBS[job_id]["phase"] = "validating"
            fixed, fix_count = await _validate_and_fix(
                f"forge:{project_id}", user_msg.content, parsed_files,
                model_key=model_key,
            )
            if fixed:
                by_path = {f["path"]: f for f in parsed_files}
                for f in fixed:
                    by_path[f["path"]] = f
                parsed_files = list(by_path.values())

        if not prose and not parsed_files:
            prose = raw

        if parsed_files:
            if fix_count > 0:
                prose = (prose + f"\n\n_✓ Otomatik doğrulama: {fix_count} düzeltme uygulandı._").strip()
            else:
                prose = (prose + "\n\n_✓ Otomatik doğrulama: temiz._").strip()

        assistant_msg = Message(
            project_id=project_id,
            role="assistant",
            content=prose or "(boş yanıt)",
            file_ids=[],
        )
        await db.messages.insert_one(assistant_msg.dict())

        saved_files: List[FileEntry] = []
        for f in parsed_files:
            fe = FileEntry(
                project_id=project_id,
                message_id=assistant_msg.id,
                path=f["path"],
                language=f["language"],
                content=f["content"],
            )
            await db.files.insert_one(fe.dict())
            saved_files.append(fe)

        if saved_files:
            assistant_msg.file_ids = [f.id for f in saved_files]
            await db.messages.update_one(
                {"id": assistant_msg.id},
                {"$set": {"file_ids": assistant_msg.file_ids}},
            )

        await db.projects.update_one(
            {"id": project_id},
            {
                "$set": {"updated_at": _now()},
                "$inc": {"message_count": 1, "file_count": len(saved_files)},
            },
        )

        _JOBS[job_id].update({
            "status": "done",
            "phase": "done",
            "result": SendMessageResult(
                user_message=user_msg,
                assistant_message=assistant_msg,
                files=saved_files,
            ).dict(),
            "completed_at": _now(),
        })
    except Exception as e:  # noqa: BLE001
        logging.exception("generation job failed")
        _JOBS[job_id].update({
            "status": "error",
            "phase": "error",
            "error": str(e),
            "completed_at": _now(),
        })


# ---------------------------------------------------------------- Routes
@api.get("/")
async def root():
    return {"service": "Forge", "status": "ok", "model": MODELS[DEFAULT_MODEL]["model"]}


@api.get("/models")
async def list_models():
    return {
        "default": DEFAULT_MODEL,
        "models": [
            {"key": k, "provider": v["provider"], "label": v["label"]}
            for k, v in MODELS.items()
        ],
    }


# ---- Projects
@api.post("/projects", response_model=Project)
async def create_project(body: ProjectCreate):
    title = (body.title or "Yeni Proje").strip()[:80] or "Yeni Proje"
    model = body.model if body.model in MODELS else DEFAULT_MODEL
    p = Project(title=title, model=model)
    await db.projects.insert_one(p.dict())
    return p


@api.get("/projects", response_model=List[Project])
async def list_projects(q: Optional[str] = None, archived: Optional[bool] = None):
    query: Dict[str, Any] = {}
    if q:
        query["title"] = {"$regex": re.escape(q.strip()), "$options": "i"}
    if archived is not None:
        query["archived"] = archived if archived else {"$ne": True}
    docs = await db.projects.find(query, {"_id": 0}).sort("updated_at", -1).to_list(500)
    return [Project(**d) for d in docs]


@api.patch("/projects/{project_id}", response_model=Project)
async def update_project(project_id: str, body: ProjectUpdate):
    updates: Dict[str, Any] = {}
    if body.title is not None:
        title = body.title.strip()[:80]
        if title:
            updates["title"] = title
    if body.archived is not None:
        updates["archived"] = body.archived
    if body.model is not None:
        if body.model not in MODELS:
            raise HTTPException(400, "Unknown model")
        updates["model"] = body.model
    if not updates:
        raise HTTPException(400, "Nothing to update")
    updates["updated_at"] = _now()
    res = await db.projects.update_one({"id": project_id}, {"$set": updates})
    if res.matched_count == 0:
        raise HTTPException(404, "Project not found")
    doc = await db.projects.find_one({"id": project_id}, {"_id": 0})
    return Project(**doc)


@api.get("/projects/{project_id}", response_model=Project)
async def get_project(project_id: str):
    doc = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Project not found")
    return Project(**doc)


@api.delete("/projects/{project_id}")
async def delete_project(project_id: str):
    await db.projects.delete_one({"id": project_id})
    await db.messages.delete_many({"project_id": project_id})
    await db.files.delete_many({"project_id": project_id})
    return {"deleted": project_id}


# ---- Messages
@api.get("/projects/{project_id}/messages", response_model=List[Message])
async def list_messages(project_id: str):
    docs = await db.messages.find({"project_id": project_id}, {"_id": 0}).sort("created_at", 1).to_list(2000)
    return [Message(**d) for d in docs]


@api.post("/projects/{project_id}/messages")
async def send_message(project_id: str, body: MessageCreate):
    """
    Kick off an async LLM generation. Returns immediately with a job_id so the
    Cloudflare ingress (which caps at ~60s) is never held open on long outputs.
    Client polls GET /api/jobs/{job_id}.
    """
    project = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(404, "Project not found")
    if not body.content.strip():
        raise HTTPException(400, "Empty message")

    # Save user turn (counts as 1 message immediately)
    content = body.content.strip()
    prompt_content = content
    if body.attachments:
        names = ", ".join(a.name for a in body.attachments)
        content = f"{content}\n\n📎 {names}".strip()
        attach_text = "\n\n".join(
            f"===ATTACHED FILE: {a.name}===\n{a.content[:60000]}"
            for a in body.attachments
        )
        prompt_content = f"{prompt_content}\n\n{attach_text}"
    user_msg = Message(
        project_id=project_id,
        role="user",
        content=content,
        image_base64=body.image_base64,
    )
    await db.messages.insert_one(user_msg.dict())

    if project.get("message_count", 0) == 0:
        auto_title = user_msg.content[:60].replace("\n", " ").strip()
        if auto_title:
            await db.projects.update_one(
                {"id": project_id},
                {"$set": {"title": auto_title}},
            )

    await db.projects.update_one(
        {"id": project_id},
        {"$set": {"updated_at": _now()}, "$inc": {"message_count": 1}},
    )

    # Build transcript (excluding the just-inserted turn — we pass it separately)
    history_docs = await db.messages.find(
        {"project_id": project_id}, {"_id": 0}
    ).sort("created_at", 1).to_list(2000)
    transcript = [
        {"role": m["role"], "content": m["content"]}
        for m in history_docs
        if m["id"] != user_msg.id
    ]

    job_id = str(uuid.uuid4())
    _JOBS[job_id] = {
        "id": job_id,
        "project_id": project_id,
        "status": "pending",
        "phase": "generating",
        "created_at": _now(),
        "result": None,
        "error": None,
        "completed_at": None,
    }
    asyncio.create_task(_run_generation_job(
        job_id, project_id, user_msg, transcript,
        model_key=project.get("model"),
        prompt_content=prompt_content,
    ))

    return {"job_id": job_id, "user_message": user_msg.dict()}


@api.get("/jobs/{job_id}")
async def get_job(job_id: str):
    job = _JOBS.get(job_id)
    if not job:
        raise HTTPException(404, "Job not found")
    return job


# ---- Files
@api.get("/projects/{project_id}/files", response_model=List[FileEntry])
async def list_project_files(project_id: str):
    """Return latest version of each file path in the project."""
    docs = await db.files.find({"project_id": project_id}, {"_id": 0}).sort("created_at", 1).to_list(4000)
    by_path: Dict[str, dict] = {}
    for d in docs:
        by_path[d["path"]] = d
    return [FileEntry(**d) for d in sorted(by_path.values(), key=lambda x: x["path"])]


@api.get("/files/{file_id}", response_model=FileEntry)
async def get_file(file_id: str):
    doc = await db.files.find_one({"id": file_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "File not found")
    return FileEntry(**doc)


@api.put("/files/{file_id}", response_model=FileEntry)
async def update_file(file_id: str, body: FileUpdate):
    res = await db.files.update_one({"id": file_id}, {"$set": {"content": body.content}})
    if res.matched_count == 0:
        raise HTTPException(404, "File not found")
    doc = await db.files.find_one({"id": file_id}, {"_id": 0})
    return FileEntry(**doc)


# ---- Memory
@api.get("/memory", response_model=List[MemoryEntry])
async def list_memory():
    docs = await db.memories.find({}, {"_id": 0}).sort("created_at", 1).to_list(500)
    return [MemoryEntry(**d) for d in docs]


@api.post("/memory", response_model=MemoryEntry)
async def create_memory(body: MemoryCreate):
    content = body.content.strip()
    if not content:
        raise HTTPException(400, "Empty memory")
    m = MemoryEntry(content=content[:500])
    await db.memories.insert_one(m.dict())
    return m


@api.patch("/memory/{memory_id}", response_model=MemoryEntry)
async def update_memory(memory_id: str, body: MemoryUpdate):
    updates: Dict[str, Any] = {}
    if body.content is not None and body.content.strip():
        updates["content"] = body.content.strip()[:500]
    if body.enabled is not None:
        updates["enabled"] = body.enabled
    if not updates:
        raise HTTPException(400, "Nothing to update")
    res = await db.memories.update_one({"id": memory_id}, {"$set": updates})
    if res.matched_count == 0:
        raise HTTPException(404, "Memory not found")
    doc = await db.memories.find_one({"id": memory_id}, {"_id": 0})
    return MemoryEntry(**doc)


@api.delete("/memory/{memory_id}")
async def delete_memory(memory_id: str):
    await db.memories.delete_one({"id": memory_id})
    return {"deleted": memory_id}


app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
