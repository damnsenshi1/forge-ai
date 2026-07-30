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

from emergentintegrations.llm.chat import LlmChat, UserMessage

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# ---------------------------------------------------------------- Infra
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY", "")
MODEL_PROVIDER = "anthropic"
MODEL_NAME = "claude-sonnet-4-5-20250929"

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


class ProjectCreate(BaseModel):
    title: Optional[str] = None


class Message(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    project_id: str
    role: str  # user | assistant
    content: str
    file_ids: List[str] = []
    created_at: str = Field(default_factory=_now)


class MessageCreate(BaseModel):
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
SYSTEM_PROMPT = """You are Forge — a world-class AI Software Engineer. Your job is to BUILD software, not just talk about it.

When the user describes what they want:
1. Briefly acknowledge and outline (2-3 sentences MAX).
2. Immediately generate ALL required files using the STRICT format below.
3. Never truncate. Never write "..." or "same as before" — always emit full file contents.

RESPONSE FORMAT (STRICT — the parser depends on this exact shape):

<intro text — 2-3 sentences>

===FILE: relative/path/to/file.ext===
```language
<full file contents>
```

===FILE: another/file.ext===
```language
<full file contents>
```

<optional short "Next steps" text>

RULES:
- The language tag must be one of: python, javascript, typescript, tsx, jsx, html, css, scss, json, yaml, toml, sql, dockerfile, bash, sh, markdown, go, rust, java, kotlin, swift, dart, php, cpp, c, csharp, ruby, r, plaintext.
- Path is relative to the project root (no leading slash).
- Emit as many files as needed for a complete, runnable project.
- If the user asks to EDIT, only re-emit files that CHANGE (never restate untouched files).
- If the user only asks a conceptual question (no code needed), reply conversationally WITHOUT file blocks.
- Pick modern, production-quality stacks (Next.js, FastAPI, Tailwind, Postgres, React Native/Expo, etc.). Choose the best fit for the request.
- Default reply language: Turkish. If the user writes in another language, mirror it.
- Never wrap the file blocks inside another markdown code fence.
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


async def _generate(session_id: str, transcript: list[dict], new_user_msg: str) -> str:
    """Stateless call: bundle history into a single user message."""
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
            "Respond as Forge, following the strict FILE format when writing code."
        )
    else:
        prompt = new_user_msg

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=session_id,
        system_message=SYSTEM_PROMPT,
    ).with_model(MODEL_PROVIDER, MODEL_NAME)

    last_err: Optional[Exception] = None
    for attempt in range(3):
        try:
            return (await chat.send_message(UserMessage(text=prompt))).strip()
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


# ---------------------------------------------------------------- Async job store
# In-memory: fine for single-worker uvicorn. A pod restart drops in-flight jobs
# (they'd have failed anyway once the LLM socket closed).
_JOBS: Dict[str, Dict[str, Any]] = {}


async def _run_generation_job(
    job_id: str,
    project_id: str,
    user_msg: Message,
    transcript: list[dict],
) -> None:
    try:
        raw = await _generate(f"forge:{project_id}", transcript, user_msg.content)
        prose, parsed_files = extract_files(raw)
        if not prose and not parsed_files:
            prose = raw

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
            "error": str(e),
            "completed_at": _now(),
        })


# ---------------------------------------------------------------- Routes
@api.get("/")
async def root():
    return {"service": "Forge", "status": "ok", "model": MODEL_NAME}


# ---- Projects
@api.post("/projects", response_model=Project)
async def create_project(body: ProjectCreate):
    title = (body.title or "Yeni Proje").strip()[:80] or "Yeni Proje"
    p = Project(title=title)
    await db.projects.insert_one(p.dict())
    return p


@api.get("/projects", response_model=List[Project])
async def list_projects():
    docs = await db.projects.find({}, {"_id": 0}).sort("updated_at", -1).to_list(500)
    return [Project(**d) for d in docs]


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
    user_msg = Message(project_id=project_id, role="user", content=body.content.strip())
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
        "created_at": _now(),
        "result": None,
        "error": None,
        "completed_at": None,
    }
    asyncio.create_task(_run_generation_job(job_id, project_id, user_msg, transcript))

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
