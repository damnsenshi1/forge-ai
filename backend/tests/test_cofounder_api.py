"""Cofounder OS backend regression tests."""
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://autonomous-builder-14.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

# module-level state
state = {}


@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    sess.headers.update({"Content-Type": "application/json"})
    return sess


# ---------- health
def test_root(s):
    r = s.get(f"{API}/", timeout=30)
    assert r.status_code == 200
    d = r.json()
    assert d["service"] == "Cofounder OS"
    assert d["model"] == "claude-sonnet-4-5-20250929"


# ---------- projects
def test_create_project(s):
    r = s.post(f"{API}/projects", json={
        "name": "TEST_Nimbus",
        "idea": "AI-native tool that turns raw meeting audio into structured co-founder briefings.",
        "stage": "ideation",
    }, timeout=30)
    assert r.status_code == 200
    d = r.json()
    assert d["name"] == "TEST_Nimbus"
    assert d["stage"] == "ideation"
    assert "id" in d and d["id"]
    assert "_id" not in d
    state["project_id"] = d["id"]


def test_list_projects(s):
    r = s.get(f"{API}/projects", timeout=30)
    assert r.status_code == 200
    arr = r.json()
    assert isinstance(arr, list) and len(arr) >= 1
    for p in arr:
        assert "_id" not in p
        assert "id" in p


def test_get_project(s):
    pid = state["project_id"]
    r = s.get(f"{API}/projects/{pid}", timeout=30)
    assert r.status_code == 200
    assert r.json()["id"] == pid


def test_get_project_404(s):
    r = s.get(f"{API}/projects/nonexistent-id", timeout=30)
    assert r.status_code == 404


# ---------- artifacts (LLM)
def test_artifact_plan(s):
    pid = state["project_id"]
    r = s.post(f"{API}/projects/{pid}/artifacts/plan", timeout=120)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["kind"] == "plan"
    c = d["content"]
    assert isinstance(c.get("phases"), list) and len(c["phases"]) >= 3
    assert isinstance(c.get("north_star"), str) and c["north_star"]


def test_artifact_pmf(s):
    pid = state["project_id"]
    r = s.post(f"{API}/projects/{pid}/artifacts/pmf", timeout=120)
    assert r.status_code == 200, r.text
    c = r.json()["content"]
    assert isinstance(c.get("score"), int)
    assert 0 <= c["score"] <= 100
    assert isinstance(c.get("verdict"), str) and c["verdict"]


def test_artifact_moat(s):
    pid = state["project_id"]
    r = s.post(f"{API}/projects/{pid}/artifacts/moat", timeout=120)
    assert r.status_code == 200, r.text
    c = r.json()["content"]
    assert isinstance(c.get("moats"), list) and len(c["moats"]) >= 2


def test_artifact_premortem(s):
    pid = state["project_id"]
    r = s.post(f"{API}/projects/{pid}/artifacts/premortem", timeout=120)
    assert r.status_code == 200, r.text
    c = r.json()["content"]
    assert isinstance(c.get("failure_modes"), list) and len(c["failure_modes"]) >= 3


def test_artifact_growth(s):
    pid = state["project_id"]
    r = s.post(f"{API}/projects/{pid}/artifacts/growth", timeout=120)
    assert r.status_code == 200, r.text
    c = r.json()["content"]
    assert isinstance(c.get("loops"), list) and len(c["loops"]) >= 2


def test_artifact_unknown_kind(s):
    pid = state["project_id"]
    r = s.post(f"{API}/projects/{pid}/artifacts/bogus", timeout=30)
    assert r.status_code == 400


def test_list_artifacts(s):
    pid = state["project_id"]
    r = s.get(f"{API}/projects/{pid}/artifacts", timeout=30)
    assert r.status_code == 200
    kinds = {a["kind"] for a in r.json()}
    assert {"plan", "pmf", "moat", "premortem", "growth"}.issubset(kinds)


# ---------- decisions
def test_create_decision(s):
    r = s.post(f"{API}/decisions", json={
        "title": "TEST_Choose Postgres over Mongo",
        "context": "Team is Postgres-native, workload is relational, need transactions.",
        "decision_type": "type1",
    }, timeout=60)
    assert r.status_code == 200
    d = r.json()
    assert d["title"].startswith("TEST_")
    assert d["decision_type"] == "type1"
    assert d.get("ai_critique") and len(d["ai_critique"]) > 20
    state["decision_id"] = d["id"]


def test_list_decisions(s):
    r = s.get(f"{API}/decisions", timeout=30)
    assert r.status_code == 200
    arr = r.json()
    assert any(d["id"] == state["decision_id"] for d in arr)


# ---------- insights
def test_insights(s):
    r = s.get(f"{API}/insights", timeout=30)
    assert r.status_code == 200
    d = r.json()
    for k in ["projects", "decisions", "artifacts", "type1_decisions", "type2_decisions", "avg_pmf_score"]:
        assert k in d
        assert isinstance(d[k], (int, float))
    assert d["projects"] >= 1
    assert d["avg_pmf_score"] > 0


# ---------- cleanup / cascade
def test_delete_decision(s):
    r = s.delete(f"{API}/decisions/{state['decision_id']}", timeout=30)
    assert r.status_code == 200


def test_delete_project_cascades_artifacts(s):
    pid = state["project_id"]
    r = s.delete(f"{API}/projects/{pid}", timeout=30)
    assert r.status_code == 200
    # verify project gone
    r2 = s.get(f"{API}/projects/{pid}", timeout=30)
    assert r2.status_code == 404
    # verify artifacts cascaded
    r3 = s.get(f"{API}/projects/{pid}/artifacts", timeout=30)
    assert r3.status_code == 200
    assert r3.json() == []
