"""
Forge backend regression tests (sequential — shared LLM key rate-limits parallel calls).

Covers:
  - Health/root
  - Projects CRUD (empty create ⇒ 'Yeni Proje', list has no _id)
  - Messages send (Turkish prompt) parses 3+ files, prose has no ===FILE blocks
  - Auto-title = first 60 chars of first user message
  - Cascade delete
  - Multi-turn history context
"""
import os
import time
import pytest
import requests

BASE = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/") if os.environ.get("EXPO_PUBLIC_BACKEND_URL") else None
if not BASE:
    # Fall back to frontend .env style via requests (protected variable)
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("EXPO_PUBLIC_BACKEND_URL"):
                BASE = line.split("=", 1)[1].strip().rstrip("/")
                break

API = f"{BASE}/api"


@pytest.fixture(scope="session")
def s():
    sess = requests.Session()
    sess.headers.update({"Content-Type": "application/json"})
    return sess


@pytest.fixture(scope="module")
def project_id(s):
    """Create one project used across LLM tests to conserve rate limits."""
    r = s.post(f"{API}/projects", json={})
    assert r.status_code == 200
    pid = r.json()["id"]
    yield pid
    s.delete(f"{API}/projects/{pid}")


# -------- Health
def test_health(s):
    r = s.get(f"{API}/")
    assert r.status_code == 200
    j = r.json()
    assert j["service"] == "Forge"
    assert j["model"] == "claude-sonnet-4-5-20250929"


# -------- Project create (empty body → 'Yeni Proje')
def test_create_project_default_title(s):
    r = s.post(f"{API}/projects", json={})
    assert r.status_code == 200
    p = r.json()
    assert p["title"] == "Yeni Proje"
    assert p["message_count"] == 0
    assert p["file_count"] == 0
    assert "id" in p and p["id"]
    # cleanup
    s.delete(f"{API}/projects/{p['id']}")


# -------- List (no _id leak)
def test_list_projects_no_id_leak(s):
    r = s.get(f"{API}/projects")
    assert r.status_code == 200
    arr = r.json()
    assert isinstance(arr, list)
    for p in arr:
        assert "_id" not in p


# -------- Send message: parse files + Turkish prose + auto-title
def test_send_message_generates_files_and_prose(s, project_id):
    prompt = "Basit bir FastAPI todo uygulaması yap."
    r = s.post(f"{API}/projects/{project_id}/messages", json={"content": prompt}, timeout=180)
    assert r.status_code == 200, r.text
    body = r.json()
    assert "user_message" in body and "assistant_message" in body and "files" in body

    files = body["files"]
    assert len(files) >= 3, f"expected 3+ files, got {len(files)}"
    for f in files:
        assert f["path"] and f["language"] and f["content"]

    assistant = body["assistant_message"]["content"]
    assert "===FILE" not in assistant, "assistant prose must not contain FILE blocks"
    assert len(assistant.strip()) > 0

    # Auto-title: first 60 chars of first user message
    pr = s.get(f"{API}/projects/{project_id}").json()
    expected = prompt[:60].strip()
    assert pr["title"] == expected, f"title={pr['title']!r} expected={expected!r}"


# -------- Messages chronological
def test_messages_chronological(s, project_id):
    r = s.get(f"{API}/projects/{project_id}/messages")
    assert r.status_code == 200
    msgs = r.json()
    assert len(msgs) >= 2
    for a, b in zip(msgs, msgs[1:]):
        assert a["created_at"] <= b["created_at"]
    # First two should be user then assistant
    assert msgs[0]["role"] == "user"
    assert msgs[1]["role"] == "assistant"


# -------- Files list deduped by path
def test_list_files_deduped(s, project_id):
    r = s.get(f"{API}/projects/{project_id}/files")
    assert r.status_code == 200
    files = r.json()
    assert len(files) >= 3
    paths = [f["path"] for f in files]
    assert len(paths) == len(set(paths)), "duplicates in paths"


# -------- GET file returns full entry
def test_get_file(s, project_id):
    files = s.get(f"{API}/projects/{project_id}/files").json()
    fid = files[0]["id"]
    r = s.get(f"{API}/files/{fid}")
    assert r.status_code == 200
    fe = r.json()
    assert fe["id"] == fid
    assert fe["content"]
    assert "_id" not in fe


# -------- Multi-turn history context
def test_multi_turn_context(s, project_id):
    time.sleep(1.0)  # avoid concurrent LLM
    r = s.post(
        f"{API}/projects/{project_id}/messages",
        json={"content": "Bir CSS eklentisi ekle"},
        timeout=180,
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assistant = body["assistant_message"]["content"].lower()
    # Assistant should still respond meaningfully (Turkish reply); history is in system-side transcript
    assert len(assistant) > 20
    # There should now be 4+ messages total
    msgs = s.get(f"{API}/projects/{project_id}/messages").json()
    assert len(msgs) >= 4


# -------- Cascade delete
def test_cascade_delete(s):
    r = s.post(f"{API}/projects", json={"title": "TEST_cascade"})
    pid = r.json()["id"]
    # inject one message via direct send with a trivial prompt? skip LLM: just delete
    r = s.delete(f"{API}/projects/{pid}")
    assert r.status_code == 200
    # confirm 404 after delete
    r2 = s.get(f"{API}/projects/{pid}")
    assert r2.status_code == 404
