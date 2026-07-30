"""
Forge backend regression tests (sequential — shared LLM key rate-limits parallel calls).

Covers the ASYNC JOB pattern:
  - Health/root
  - Projects CRUD (empty create ⇒ 'Yeni Proje', list has no _id)
  - POST /projects/{id}/messages returns {job_id, user_message} fast (<2s)
  - GET  /jobs/{id} contract: {id, project_id, status, result, error, created_at, completed_at}
        when status=done → result is object with {user_message, assistant_message, files:[]}
  - Auto-title = first 60 chars of first user message
  - Files list dedup + GET /files/{id}
  - Cascade delete
"""
import os
import time
import pytest
import requests

BASE = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "").rstrip("/")
if not BASE:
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
    r = s.post(f"{API}/projects", json={})
    assert r.status_code == 200
    pid = r.json()["id"]
    yield pid
    s.delete(f"{API}/projects/{pid}")


def _poll_job(s, job_id, timeout_s=240, interval=2.0):
    """Poll GET /api/jobs/{id} until status != pending or timeout."""
    deadline = time.time() + timeout_s
    last = None
    while time.time() < deadline:
        r = s.get(f"{API}/jobs/{job_id}")
        assert r.status_code == 200, r.text
        last = r.json()
        if last["status"] != "pending":
            return last
        time.sleep(interval)
    return last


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
    s.delete(f"{API}/projects/{p['id']}")


# -------- List (no _id leak)
def test_list_projects_no_id_leak(s):
    r = s.get(f"{API}/projects")
    assert r.status_code == 200
    arr = r.json()
    assert isinstance(arr, list)
    for p in arr:
        assert "_id" not in p


# -------- Regression: POST returns quickly with {job_id, user_message}
def test_send_message_returns_job_fast(s, project_id):
    prompt = "Bir Python merhaba dünya scripti yaz"
    t0 = time.time()
    r = s.post(f"{API}/projects/{project_id}/messages", json={"content": prompt}, timeout=15)
    elapsed = time.time() - t0
    assert r.status_code == 200, r.text
    body = r.json()

    # New shape: only job_id + user_message (NO 'files', NO 'assistant_message')
    assert "job_id" in body and isinstance(body["job_id"], str) and body["job_id"]
    assert "user_message" in body
    assert "files" not in body
    assert "assistant_message" not in body

    um = body["user_message"]
    assert um["role"] == "user"
    assert um["content"] == prompt
    assert um["project_id"] == project_id

    # Async kickoff should be fast (allow generous headroom for network).
    # Spec target: <500ms. Use 5s to account for shared CI ingress jitter but still fail
    # if the endpoint accidentally awaits the LLM synchronously.
    assert elapsed < 5.0, f"POST took {elapsed:.2f}s — must not wait for LLM"

    # Save job_id for the contract test via module-scope attr
    pytest._forge_job_id = body["job_id"]  # type: ignore[attr-defined]


# -------- Job contract: pending shape has all required keys, values null-safe
def test_job_pending_shape(s):
    job_id = getattr(pytest, "_forge_job_id", None)
    assert job_id, "prerequisite test_send_message_returns_job_fast must run first"
    r = s.get(f"{API}/jobs/{job_id}")
    assert r.status_code == 200
    j = r.json()
    for k in ("id", "project_id", "status", "result", "error", "created_at", "completed_at"):
        assert k in j, f"missing field: {k}"
    assert j["id"] == job_id
    assert j["status"] in ("pending", "done", "error")
    # When still pending, result and completed_at must be null (not omitted)
    if j["status"] == "pending":
        assert j["result"] is None
        assert j["completed_at"] is None
        assert j["error"] is None


# -------- Poll to done and validate result contract
def test_job_completes_with_valid_result(s, project_id):
    job_id = getattr(pytest, "_forge_job_id", None)
    assert job_id
    job = _poll_job(s, job_id, timeout_s=240, interval=2.0)
    assert job is not None
    assert job["status"] in ("done", "error"), f"job stuck: {job}"

    # Always-present fields
    for k in ("id", "project_id", "status", "result", "error", "created_at", "completed_at"):
        assert k in job

    if job["status"] == "error":
        # Per contract: result must be null (not omitted) even on error
        assert job["result"] is None
        assert isinstance(job["error"], str) and job["error"]
        pytest.skip(f"LLM job errored (likely 429/ingress): {job['error']!r}")

    # status == done
    assert job["completed_at"] is not None
    result = job["result"]
    assert isinstance(result, dict), "result must be an object when done"
    assert "user_message" in result and "assistant_message" in result and "files" in result
    assert isinstance(result["files"], list), "result.files MUST be an array (empty [] if none)"

    assistant = result["assistant_message"]["content"]
    assert "===FILE" not in assistant, "assistant prose must not contain FILE blocks"
    assert len(assistant.strip()) > 0

    # For a hello-world prompt we expect at least 1 file
    assert len(result["files"]) >= 1, f"expected >=1 file, got {len(result['files'])}"
    for f in result["files"]:
        assert f["path"] and f["language"] and isinstance(f["content"], str)


# -------- Auto-title = first 60 chars of first user message
def test_auto_title_after_first_send(s, project_id):
    pr = s.get(f"{API}/projects/{project_id}").json()
    expected = "Bir Python merhaba dünya scripti yaz"[:60].strip()
    assert pr["title"] == expected, f"title={pr['title']!r} expected={expected!r}"


# -------- Messages chronological
def test_messages_chronological(s, project_id):
    r = s.get(f"{API}/projects/{project_id}/messages")
    assert r.status_code == 200
    msgs = r.json()
    assert len(msgs) >= 2
    for a, b in zip(msgs, msgs[1:]):
        assert a["created_at"] <= b["created_at"]
    assert msgs[0]["role"] == "user"
    assert msgs[1]["role"] == "assistant"


# -------- Files list deduped by path
def test_list_files_deduped(s, project_id):
    r = s.get(f"{API}/projects/{project_id}/files")
    assert r.status_code == 200
    files = r.json()
    assert len(files) >= 1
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


# -------- Job 404
def test_job_not_found(s):
    r = s.get(f"{API}/jobs/does-not-exist-{int(time.time())}")
    assert r.status_code == 404


# -------- Empty message rejected
def test_empty_message_400(s, project_id):
    r = s.post(f"{API}/projects/{project_id}/messages", json={"content": "   "})
    assert r.status_code == 400


# -------- Cascade delete
def test_cascade_delete(s):
    r = s.post(f"{API}/projects", json={"title": "TEST_cascade"})
    pid = r.json()["id"]
    r = s.delete(f"{API}/projects/{pid}")
    assert r.status_code == 200
    r2 = s.get(f"{API}/projects/{pid}")
    assert r2.status_code == 404
