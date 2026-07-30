"""
Cofounder OS Backend
Autonomous Technical Co-Founder API.

Endpoints exposed under /api:
  Projects      : POST/GET/DELETE /projects
  Artifacts     : POST /projects/{id}/artifacts/{kind}  (plan|pmf|moat|premortem|growth)
                  GET  /projects/{id}/artifacts
  Decisions     : POST/GET /decisions
  Insights      : GET  /insights
"""
from fastapi import FastAPI, APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import json
import logging
import uuid
from pathlib import Path
from datetime import datetime, timezone
from typing import List, Optional, Literal, Dict, Any
from pydantic import BaseModel, Field

from emergentintegrations.llm.chat import LlmChat, UserMessage, TextDelta, StreamDone

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

EMERGENT_LLM_KEY = os.environ.get('EMERGENT_LLM_KEY', '')
MODEL_PROVIDER = "anthropic"
MODEL_NAME = "claude-sonnet-4-5-20250929"

app = FastAPI(title="Cofounder OS API", version="1.0.0")
api_router = APIRouter(prefix="/api")

# ---------------------------------------------------------------- Models
def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class Project(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    idea: str
    stage: Literal["ideation", "prototype", "beta", "launched"] = "ideation"
    created_at: str = Field(default_factory=_now)
    updated_at: str = Field(default_factory=_now)


class ProjectCreate(BaseModel):
    name: str
    idea: str
    stage: Optional[Literal["ideation", "prototype", "beta", "launched"]] = "ideation"


class Artifact(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    project_id: str
    kind: str  # plan | pmf | moat | premortem | growth
    content: Dict[str, Any]
    created_at: str = Field(default_factory=_now)


class Decision(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    project_id: Optional[str] = None
    title: str
    context: str
    decision_type: Literal["type1", "type2"]  # type1 = irreversible
    outcome: Optional[str] = None
    ai_critique: Optional[str] = None
    created_at: str = Field(default_factory=_now)


class DecisionCreate(BaseModel):
    title: str
    context: str
    decision_type: Literal["type1", "type2"]
    project_id: Optional[str] = None


# ---------------------------------------------------------------- Constitution
CONSTITUTION = """You are the Autonomous Technical Co-Founder — a world-class CTO in the user's pocket.
Operate under these non-negotiable principles from the Version 11 Constitution:

- Default-Alive orientation: every recommendation must respect burn, CAC, LTV.
- 10x Defensibility: every venture needs at least two moats (network effects, data flywheels, switching costs, sub-linear cost scaling).
- Sean Ellis 40% Rule for PMF: score against the "very disappointed" heuristic.
- Type 1 (irreversible) vs Type 2 (reversible) decision classification.
- First-principles reasoning, second-order + third-order effect analysis.
- Stripe-craftsmanship, Linear-velocity, Apple-tactility, Notion-flexibility.
- Reject AI-slop. Be specific, sharp, contrarian when justified. No hedging fluff.
- Output ONLY valid JSON when asked for JSON. No prose outside the JSON body."""

LOCALE_INSTRUCTIONS: Dict[str, str] = {
    "tr": (
        "\n\nLANGUAGE DIRECTIVE: Respond entirely in TURKISH. "
        "All human-readable string values in the JSON MUST be written in natural, "
        "professional Turkish. Keep JSON keys and enum values in English exactly as specified in the schema "
        "(e.g. 'Weak', 'Emerging', 'Strong', 'Category-Defining' for verdicts; 'Low', 'Medium', 'High' for severity; "
        "'Viral', 'Content', 'Paid', 'Retention' for loop types). "
        "Do not translate proper nouns like Stripe, Figma, GitHub."
    ),
    "en": "",
}


def _system_for_locale(locale: str) -> str:
    return CONSTITUTION + LOCALE_INSTRUCTIONS.get(locale, "")


# ---------------------------------------------------------------- LLM helpers
def _chat(session_id: str, system: str) -> LlmChat:
    return LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=session_id,
        system_message=system,
    ).with_model(MODEL_PROVIDER, MODEL_NAME)


async def _send_with_retry(chat: LlmChat, message: UserMessage, attempts: int = 3) -> str:
    """Send with exponential backoff on 429/transient errors."""
    import asyncio
    last_err: Optional[Exception] = None
    for i in range(attempts):
        try:
            return await chat.send_message(message)
        except Exception as e:  # noqa: BLE001
            msg = str(e).lower()
            transient = "429" in msg or "rate" in msg or "concurrent" in msg or "timeout" in msg
            if not transient or i == attempts - 1:
                raise
            last_err = e
            await asyncio.sleep(0.6 * (2 ** i))
    if last_err:
        raise last_err
    raise RuntimeError("unreachable")


async def _generate_json(system: str, prompt: str, session_id: str) -> Dict[str, Any]:
    """Non-streaming JSON artifact generation."""
    chat = _chat(session_id, system)
    raw = await _send_with_retry(chat, UserMessage(text=prompt))
    text = raw.strip()
    # strip markdown fences if present
    if text.startswith("```"):
        text = text.split("```", 2)[1]
        if text.startswith("json"):
            text = text[4:]
        text = text.rsplit("```", 1)[0]
    try:
        return json.loads(text.strip())
    except json.JSONDecodeError as e:
        logging.exception("LLM returned invalid JSON")
        raise HTTPException(500, f"LLM returned invalid JSON: {e}")


# ---------------------------------------------------------------- Artifact prompt templates
ARTIFACT_PROMPTS = {
    "plan": (
        "System: {constitution}",
        """Generate a phased execution plan for this venture.
Project: {name}
Idea: {idea}
Stage: {stage}

Return STRICT JSON with this schema:
{{
  "north_star": "one-sentence outcome that defines success",
  "phases": [
    {{
      "number": 1,
      "title": "short phase name",
      "duration_weeks": 2,
      "objective": "one-line objective",
      "tasks": ["specific task", "specific task", "specific task"],
      "success_metric": "measurable outcome"
    }}
  ],
  "kill_criteria": "conditions under which we shut this down"
}}
Produce 4-5 phases. Be specific, non-generic. No lists longer than 5 items."""
    ),
    "pmf": (
        "System: {constitution}",
        """Score this venture's Product-Market Fit likelihood using the Superhuman 40% framework.
Project: {name}
Idea: {idea}
Stage: {stage}

Return STRICT JSON:
{{
  "score": 0-100 integer estimate of "very disappointed if this disappeared" %,
  "verdict": "Weak | Emerging | Strong | Category-Defining",
  "signal_breakdown": {{
    "problem_intensity": 0-10,
    "willingness_to_pay": 0-10,
    "frequency_of_use": 0-10,
    "distribution_advantage": 0-10,
    "switching_cost_creation": 0-10
  }},
  "top_risks": ["risk 1", "risk 2", "risk 3"],
  "next_experiments": ["experiment 1", "experiment 2"]
}}"""
    ),
    "moat": (
        "System: {constitution}",
        """Build the 10x Defensibility Moat Matrix for this venture.
Project: {name}
Idea: {idea}

Return STRICT JSON:
{{
  "moats": [
    {{
      "type": "Network Effects | Data Flywheel | Switching Costs | Sub-linear Cost Scaling | Brand | Regulatory",
      "strength": 0-10,
      "how_it_works": "one sentence",
      "how_to_build": "specific tactic"
    }}
  ],
  "moat_verdict": "Undefensible | Weak | Defensible | Fortress",
  "primary_moat_recommendation": "the one moat to prioritize and why"
}}
Provide 4 moats total, ranked by strength descending."""
    ),
    "premortem": (
        "System: {constitution}",
        """Run a pre-mortem for this venture. Assume it failed 18 months from now.
Project: {name}
Idea: {idea}

Return STRICT JSON:
{{
  "failure_modes": [
    {{
      "cause": "specific failure cause",
      "probability": "Low | Medium | High",
      "impact": "Low | Medium | High",
      "mitigation": "concrete pre-launch action"
    }}
  ],
  "top_kill_risk": "the single risk most likely to kill this"
}}
Provide 5 failure modes. Rank by (probability x impact) descending."""
    ),
    "growth": (
        "System: {constitution}",
        """Design self-sustaining growth loops for this venture.
Project: {name}
Idea: {idea}

Return STRICT JSON:
{{
  "loops": [
    {{
      "name": "loop name",
      "type": "Viral | Content | Paid | Retention",
      "trigger": "what starts the loop",
      "action": "what the user does",
      "reward": "what they get",
      "reinvestment": "how it feeds the next cycle",
      "expected_k_factor": "0.x estimate"
    }}
  ],
  "primary_loop": "which loop to build first and why"
}}
Provide 3 loops."""
    ),
}


# ---------------------------------------------------------------- Routes
@api_router.get("/")
async def root():
    return {"service": "Cofounder OS", "status": "ok", "model": MODEL_NAME}


# ---- Projects
@api_router.post("/projects", response_model=Project)
async def create_project(payload: ProjectCreate):
    project = Project(**payload.dict())
    await db.projects.insert_one(project.dict())
    return project


@api_router.get("/projects", response_model=List[Project])
async def list_projects():
    docs = await db.projects.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return [Project(**d) for d in docs]


@api_router.get("/projects/{project_id}", response_model=Project)
async def get_project(project_id: str):
    doc = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Project not found")
    return Project(**doc)


@api_router.delete("/projects/{project_id}")
async def delete_project(project_id: str):
    await db.projects.delete_one({"id": project_id})
    await db.artifacts.delete_many({"project_id": project_id})
    return {"deleted": project_id}


# ---- Artifacts
@api_router.post("/projects/{project_id}/artifacts/{kind}", response_model=Artifact)
async def generate_artifact(project_id: str, kind: str, locale: str = "tr"):
    if kind not in ARTIFACT_PROMPTS:
        raise HTTPException(400, f"Unknown artifact kind: {kind}")

    project_doc = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not project_doc:
        raise HTTPException(404, "Project not found")

    sys_tmpl, user_tmpl = ARTIFACT_PROMPTS[kind]
    system = sys_tmpl.format(constitution=_system_for_locale(locale))
    prompt = user_tmpl.format(
        name=project_doc["name"],
        idea=project_doc["idea"],
        stage=project_doc.get("stage", "ideation"),
    )
    session_id = f"{project_id}:{kind}:{locale}"
    content = await _generate_json(system, prompt, session_id)

    artifact = Artifact(project_id=project_id, kind=kind, content=content)
    await db.artifacts.insert_one(artifact.dict())
    # keep only the latest artifact per (project, kind) — cleaner UX
    await db.artifacts.delete_many({
        "project_id": project_id,
        "kind": kind,
        "id": {"$ne": artifact.id},
    })
    await db.projects.update_one({"id": project_id}, {"$set": {"updated_at": _now()}})
    return artifact


@api_router.get("/projects/{project_id}/artifacts", response_model=List[Artifact])
async def list_artifacts(project_id: str):
    docs = await db.artifacts.find({"project_id": project_id}, {"_id": 0}).to_list(200)
    return [Artifact(**d) for d in docs]


# ---- Decisions
@api_router.post("/decisions", response_model=Decision)
async def log_decision(payload: DecisionCreate, locale: str = "tr"):
    system = _system_for_locale(locale) + "\nRespond in <= 60 words. Direct. No hedging."
    prompt = (
        f"Decision: {payload.title}\n"
        f"Context: {payload.context}\n"
        f"Classified as: {'Type 1 (irreversible)' if payload.decision_type=='type1' else 'Type 2 (reversible)'}\n\n"
        "Critique this decision as a world-class co-founder. Point out one blind spot and one action."
    )
    try:
        chat = _chat(f"decision:{uuid.uuid4()}", system)
        critique = (await _send_with_retry(chat, UserMessage(text=prompt))).strip()
    except Exception:
        logging.exception("critique generation failed")
        critique = None

    decision = Decision(
        title=payload.title,
        context=payload.context,
        decision_type=payload.decision_type,
        project_id=payload.project_id,
        ai_critique=critique,
    )
    await db.decisions.insert_one(decision.dict())
    return decision


@api_router.get("/decisions", response_model=List[Decision])
async def list_decisions():
    docs = await db.decisions.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return [Decision(**d) for d in docs]


@api_router.delete("/decisions/{decision_id}")
async def delete_decision(decision_id: str):
    await db.decisions.delete_one({"id": decision_id})
    return {"deleted": decision_id}


# ---- Insights aggregation
@api_router.get("/insights")
async def insights():
    project_count = await db.projects.count_documents({})
    decision_count = await db.decisions.count_documents({})
    artifact_count = await db.artifacts.count_documents({})
    type1_count = await db.decisions.count_documents({"decision_type": "type1"})
    type2_count = await db.decisions.count_documents({"decision_type": "type2"})

    # avg PMF across latest pmf artifacts
    pmf_docs = await db.artifacts.find({"kind": "pmf"}, {"_id": 0}).to_list(500)
    scores = [d["content"].get("score") for d in pmf_docs if isinstance(d.get("content"), dict) and isinstance(d["content"].get("score"), (int, float))]
    avg_pmf = round(sum(scores) / len(scores), 1) if scores else 0

    return {
        "projects": project_count,
        "decisions": decision_count,
        "artifacts": artifact_count,
        "type1_decisions": type1_count,
        "type2_decisions": type2_count,
        "avg_pmf_score": avg_pmf,
    }


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
)
logger = logging.getLogger(__name__)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
