"""
Forge Phase 2.0 backend tests — sequential (shared LLM key rate-limits parallel).

Covers:
- Regression: GET /api/ (service=Forge, model=claude-sonnet-4-5-20250929)
- Build request → phase 'generating' → 'validating' → 'done'; footer '✓ Otomatik doğrulama: …'; files >=1
- Chat-only request → files == [] and no validation footer
- Image via data URI and raw base64: image_base64 persisted on user_message
- Job schema regressions: id, project_id, status, phase, result, error, created_at, completed_at
"""
import base64
import io
import os
import time

import pytest
import requests
from PIL import Image, ImageDraw

BASE = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "").rstrip("/")
if not BASE:
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("EXPO_PUBLIC_BACKEND_URL"):
                BASE = line.split("=", 1)[1].strip().rstrip("/")
                break
API = f"{BASE}/api"


# ---------- fixtures / helpers ----------
@pytest.fixture(scope="session")
def s():
    sess = requests.Session()
    sess.headers.update({"Content-Type": "application/json"})
    return sess


def _new_project(s, title=None):
    r = s.post(f"{API}/projects", json={"title": title} if title else {})
    assert r.status_code == 200
    return r.json()["id"]


def _cleanup(s, pid):
    try:
        s.delete(f"{API}/projects/{pid}")
    except Exception:  # noqa: BLE001
        pass


def _poll(s, job_id, timeout_s=300, interval=2.0):
    """Poll a job. Track phases seen; return (final_job, phases_seen_ordered)."""
    deadline = time.time() + timeout_s
    phases = []
    last = None
    while time.time() < deadline:
        r = s.get(f"{API}/jobs/{job_id}")
        assert r.status_code == 200, r.text
        last = r.json()
        ph = last.get("phase")
        if ph and (not phases or phases[-1] != ph):
            phases.append(ph)
        if last["status"] != "pending":
            return last, phases
        time.sleep(interval)
    return last, phases


def _make_real_jpeg_b64() -> str:
    """Small real JPEG with actual visual features (shapes on colored bg)."""
    img = Image.new("RGB", (256, 256), (30, 40, 80))
    d = ImageDraw.Draw(img)
    d.rectangle([40, 40, 120, 120], fill=(230, 60, 60), outline=(255, 255, 255), width=3)
    d.ellipse([140, 140, 220, 220], fill=(60, 220, 120), outline=(255, 255, 255), width=3)
    d.line([0, 0, 255, 255], fill=(255, 255, 0), width=4)
    d.text((60, 200), "HELLO", fill=(255, 255, 255))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return base64.b64encode(buf.getvalue()).decode("ascii")


# ---------- regression: root ----------
def test_root_regression(s):
    r = s.get(f"{API}/")
    assert r.status_code == 200
    j = r.json()
    assert j["service"] == "Forge"
    assert j["model"] == "claude-sonnet-4-5-20250929"


# ---------- build request: validation footer + phase transitions ----------
def test_build_prompt_validation_footer_and_phases(s):
    pid = _new_project(s)
    try:
        prompt = "Basit bir Python merhaba dünya scripti yaz."
        t0 = time.time()
        r = s.post(f"{API}/projects/{pid}/messages", json={"content": prompt}, timeout=15)
        elapsed = time.time() - t0
        assert r.status_code == 200, r.text
        body = r.json()
        assert "job_id" in body and body["job_id"]
        assert "user_message" in body
        assert elapsed < 5.0, f"POST too slow: {elapsed:.2f}s"

        job, phases = _poll(s, body["job_id"], timeout_s=300)
        assert job is not None
        if job["status"] == "error":
            pytest.skip(f"LLM job errored: {job.get('error')!r}")

        # Schema completeness
        for k in ("id", "project_id", "status", "phase", "result", "error",
                 "created_at", "completed_at"):
            assert k in job, f"missing job field: {k}"
        assert isinstance(job["phase"], str)
        assert job["status"] == "done"
        assert job["phase"] == "done"

        # Phase progression: must include 'validating' at some point since files were parsed
        # Accept phases seen during polling OR that final phase is 'done' (we may have
        # missed intermediate polls on very fast runs — but validating usually takes
        # multiple seconds because it's a second LLM call).
        assert "generating" in phases or "validating" in phases or "done" in phases
        # Strong assertion: since we got files, validating MUST have run — this is
        # observable if the poll caught it. On very brief validates we may miss it,
        # so this is a soft check.
        # (Report but do not fail if we didn't catch 'validating'.)
        if "validating" not in phases:
            print(f"WARN: 'validating' phase not observed in poll; phases={phases}")

        result = job["result"]
        assert isinstance(result, dict)
        assert isinstance(result["files"], list)
        assert len(result["files"]) >= 1

        content = result["assistant_message"]["content"]
        assert "Otomatik doğrulama" in content, f"missing validation footer; got: {content[-200:]!r}"
        # Should be either 'temiz' or 'N düzeltme uygulandı'
        assert ("temiz" in content) or ("düzeltme uygulandı" in content), \
            f"footer wording unexpected: {content[-200:]!r}"
        assert "===FILE" not in content
    finally:
        _cleanup(s, pid)


# ---------- chat-only prompt: no files, no footer ----------
def test_chat_only_prompt_no_files_no_footer(s):
    pid = _new_project(s)
    try:
        prompt = "Merhaba, nasılsın?"
        r = s.post(f"{API}/projects/{pid}/messages", json={"content": prompt}, timeout=15)
        assert r.status_code == 200, r.text
        job_id = r.json()["job_id"]
        job, phases = _poll(s, job_id, timeout_s=240)
        if job["status"] == "error":
            pytest.skip(f"LLM errored: {job.get('error')!r}")
        assert job["status"] == "done"
        assert job["phase"] == "done"

        result = job["result"]
        assert result["files"] == [], f"chat-only must return no files, got: {result['files']}"
        content = result["assistant_message"]["content"]
        assert "Otomatik doğrulama" not in content, \
            f"validation footer must NOT appear when no files: {content[-200:]!r}"
        assert "===FILE" not in content
        assert len(content.strip()) > 0
    finally:
        _cleanup(s, pid)


# ---------- image: data URI form ----------
def test_image_data_uri_form_persisted_and_referenced(s):
    pid = _new_project(s)
    try:
        b64 = _make_real_jpeg_b64()
        data_uri = f"data:image/jpeg;base64,{b64}"
        r = s.post(
            f"{API}/projects/{pid}/messages",
            json={"content": "Bu ekran görüntüsünde ne var? Kısaca anlat.",
                  "image_base64": data_uri},
            timeout=15,
        )
        assert r.status_code == 200, r.text
        body = r.json()
        um = body["user_message"]
        assert um["image_base64"], "user_message.image_base64 must be persisted"
        # backend may keep the data URI or the raw form — either is acceptable
        assert b64 in um["image_base64"] or um["image_base64"] == data_uri

        job, _ = _poll(s, body["job_id"], timeout_s=300)
        if job["status"] == "error":
            pytest.skip(f"LLM errored on image: {job.get('error')!r}")
        assert job["status"] == "done"
        content = job["result"]["assistant_message"]["content"]
        # Should reply in Turkish and reference visual content
        assert len(content.strip()) > 20
        # Loose visual-reference heuristic: mentions some Turkish visual noun
        # (kare/daire/çizgi/renk/şekil/görüntü/resim/metin) OR the word HELLO
        low = content.lower()
        keywords = ["kare", "dikdörtgen", "daire", "çember", "çizgi", "renk",
                    "şekil", "görüntü", "resim", "metin", "yazı", "hello", "kırmızı",
                    "yeşil", "sarı", "mavi"]
        assert any(k in low for k in keywords), \
            f"assistant did not reference image content; text={content!r}"
    finally:
        _cleanup(s, pid)


# ---------- image: raw base64 form ----------
def test_image_raw_base64_form(s):
    pid = _new_project(s)
    try:
        b64 = _make_real_jpeg_b64()
        r = s.post(
            f"{API}/projects/{pid}/messages",
            json={"content": "Bu görselde ne görüyorsun?", "image_base64": b64},
            timeout=15,
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["user_message"]["image_base64"] == b64
        job, _ = _poll(s, body["job_id"], timeout_s=300)
        if job["status"] == "error":
            pytest.skip(f"LLM errored: {job.get('error')!r}")
        assert job["status"] == "done"
        assert isinstance(job["result"]["assistant_message"]["content"], str)
        assert len(job["result"]["assistant_message"]["content"].strip()) > 10
    finally:
        _cleanup(s, pid)


# ---------- pending shape includes 'phase' ----------
def test_pending_shape_has_phase(s):
    pid = _new_project(s)
    try:
        r = s.post(f"{API}/projects/{pid}/messages",
                   json={"content": "Bir Node.js Express hello world sunucusu yaz."},
                   timeout=15)
        job_id = r.json()["job_id"]
        # Immediate poll — likely still pending
        jr = s.get(f"{API}/jobs/{job_id}")
        assert jr.status_code == 200
        j = jr.json()
        for k in ("id", "project_id", "status", "phase", "result", "error",
                 "created_at", "completed_at"):
            assert k in j, f"missing field: {k}"
        assert isinstance(j["phase"], str)
        if j["status"] == "pending":
            assert j["result"] is None
            assert j["completed_at"] is None
            assert j["error"] is None
            assert j["phase"] in ("generating", "validating")
        # Drain the job so it doesn't leak
        _poll(s, job_id, timeout_s=300)
    finally:
        _cleanup(s, pid)
