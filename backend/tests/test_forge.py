import asyncio
import json
import time

import httpx
import pytest
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

import auth
import llm
import server
from protocol import clean_path, extract_files, visible_text

SITE = """Tek sayfalık site yazdım.

===FILE: index.html===
```html
<h1>Merhaba</h1>
```
===END FILE===

===FILE: README.md===
```markdown
Çalıştır:
```bash
open index.html
```
Bitti.
```
===END FILE===

## Sonraki adımlar
Aç ve bak."""


def sse(text, gemini=False):
    chunks = [text[i:i + 40] for i in range(0, len(text), 40)]
    if gemini:
        return "".join(f"data: {json.dumps({'candidates': [{'content': {'parts': [{'text': c}]}}]})}\r\n\r\n" for c in chunks)
    return "".join(f"data: {json.dumps({'choices': [{'delta': {'content': c}}]})}\n\n" for c in chunks) + "data: [DONE]\n\n"


@pytest.fixture
def forge(monkeypatch):
    """Sahte veritabanı ve sahte yapay zekâ ile sunucu. ai.replies sırayla döner."""
    monkeypatch.setattr(server, "db", AsyncMongoMockClient()["t"])
    for k, v in {"ALLOWED_EMAILS": "a@x.com, b@x.com", "GEMINI_API_KEY": "g", "OPENROUTER_API_KEY": "o",
                 "ANTHROPIC_API_KEY": "p", "ALLOW_PAID": "0", "DAILY_LIMIT": "100"}.items():
        monkeypatch.setenv(k, v)
    auth._FAILS.clear()
    llm._BUSY.clear()
    server.JOBS.clear()

    class Ai:
        replies = []
        requests = []

    ai = Ai()
    ai.replies, ai.requests = [], []

    def handler(req):
        gemini = "googleapis" in str(req.url)
        assert (req.headers.get("x-goog-api-key") == "g") == gemini and ("authorization" in req.headers) != gemini
        body = json.loads(req.content)
        if gemini:  # testler tek biçimle baksın
            assert "model" not in body and req.url.params["alt"] == "sse"
            text = lambda ps: "".join(p.get("text", "") for p in ps)
            body["messages"] = [{"role": "system", "content": text(body["system_instruction"]["parts"])}] + [
                {"role": {"model": "assistant"}.get(c["role"], c["role"]), "content": text(c["parts"]), "parts": c["parts"]} for c in body["contents"]]
        ai.requests.append((str(req.url), body))
        r = ai.replies.pop(0) if ai.replies else "tamam"
        return httpx.Response(r, text="hata") if isinstance(r, int) else httpx.Response(200, text=sse(r, gemini))

    real = httpx.AsyncClient
    monkeypatch.setattr(llm.httpx, "AsyncClient", lambda **k: real(transport=httpx.MockTransport(handler)))

    monkeypatch.setattr(llm, "ROUND_WAIT", 0)
    monkeypatch.setattr(llm, "OPENING", False)
    monkeypatch.setattr(llm, "_THINKING_OK", True)
    with TestClient(server.app) as c:
        c.ai = ai
        yield c


def signup(c, email="a@x.com"):
    r = c.post("/api/auth/login", json={"email": email, "password": "sifre1234"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def ask(c, h, pid, text, **extra):
    r = c.post(f"/api/projects/{pid}/messages", json={"content": text, **extra}, headers=h)
    assert r.status_code == 200, r.text
    for _ in range(200):
        job = c.get(f"/api/jobs/{r.json()['job_id']}", headers=h).json()
        if job["status"] != "pending":
            return job
        time.sleep(.01)
    raise AssertionError("iş bitmedi")


def new_project(c, h):
    return c.post("/api/projects", json={}, headers=h).json()["id"]


# ---- giriş
def test_everything_needs_login(forge):
    for method, path in [("get", "/api/projects"), ("get", "/api/models"), ("get", "/api/memory"), ("get", "/api/me"),
                         ("get", "/api/files/x"), ("get", "/api/jobs/x"), ("delete", "/api/projects/x"), ("post", "/api/projects")]:
        kw = {"json": {}} if method == "post" else {}
        assert getattr(forge, method)(path, **kw).status_code == 401, path
    assert forge.get("/").status_code == 200


def test_only_listed_emails_get_an_account(forge):
    post = lambda email, password: forge.post("/api/auth/login", json={"email": email, "password": password})
    assert post("yabanci@x.com", "sifre1234").status_code == 401
    assert post("a@x.com", "kisa").status_code == 400
    assert post("a@x.com", "sifre1234").status_code == 200      # ilk giriş hesabı açar
    assert post("a@x.com", "baskasifre").status_code == 401     # sonrası yalnız o şifreyle
    assert post("a@x.com", "sifre1234").status_code == 200


def test_login_logout_and_throttle(forge):
    h = signup(forge)
    assert forge.get("/api/me", headers=h).json()["email"] == "a@x.com"
    assert forge.post("/api/auth/login", json={"email": "A@x.com ", "password": "sifre1234"}).status_code == 200
    forge.post("/api/auth/logout", headers=h)
    assert forge.get("/api/me", headers=h).status_code == 401
    codes = [forge.post("/api/auth/login", json={"email": "a@x.com", "password": "yanlis"}).status_code for _ in range(9)]
    assert codes[:8] == [401] * 8 and codes[8] == 429


def test_users_cannot_touch_each_other(forge):
    a, b = signup(forge), signup(forge, "b@x.com")
    pid = new_project(forge, a)
    forge.ai.replies = [SITE]
    job = ask(forge, a, pid, "site yap")
    fid = job["result"]["files"][0]["id"]
    forge.post("/api/memory", json={"content": "gizli"}, headers=a)
    assert forge.get("/api/projects", headers=b).json() == []
    assert forge.get("/api/memory", headers=b).json() == []
    for path in (f"/api/projects/{pid}", f"/api/projects/{pid}/messages", f"/api/projects/{pid}/files", f"/api/files/{fid}", f"/api/jobs/{job['id']}"):
        assert forge.get(path, headers=b).status_code == 404, path
    assert forge.put(f"/api/files/{fid}", json={"content": "x"}, headers=b).status_code == 404
    assert forge.delete(f"/api/projects/{pid}", headers=b).status_code == 404
    assert len(forge.get(f"/api/projects/{pid}/files", headers=a).json()) == 2


# ---- üretim
def test_build_and_followup_sees_current_code(forge):
    h = signup(forge)
    pid = new_project(forge, h)
    forge.ai.replies = [SITE, "===FILE: index.html===\n```html\n<h1>Yeni</h1>\n```\n===END FILE===\n===DELETE: README.md==="]
    job = ask(forge, h, pid, "site yap")
    files = {f["path"]: f for f in job["result"]["files"]}
    assert files["README.md"]["content"].endswith("Bitti.\n") and "open index.html" in files["README.md"]["content"]
    assert "===" not in job["result"]["assistant_message"]["content"]
    assert len(forge.ai.requests) == 1  # temiz kodda ikinci istek yok

    forge.put(f"/api/files/{files['index.html']['id']}", json={"content": "<h1>Elle düzenledim</h1>"}, headers=h)
    ask(forge, h, pid, "başlığı değiştir")
    sent = forge.ai.requests[1][1]["messages"]
    assert "Elle düzenledim" in sent[-1]["content"]      # güncel kod gidiyor
    assert [m["role"] for m in sent] == ["system", "user", "assistant", "user"]
    now = forge.get(f"/api/projects/{pid}/files", headers=h).json()
    assert [(f["path"], f["content"]) for f in now] == [("index.html", "<h1>Yeni</h1>\n")]
    p = forge.get(f"/api/projects/{pid}", headers=h).json()
    assert (p["title"], p["message_count"], p["file_count"]) == ("site yap", 4, 1)


def test_broken_python_is_repaired(forge):
    h = signup(forge)
    pid = new_project(forge, h)
    f = "===FILE: a.py===\n```python\n{}\n```\n===END FILE==="
    forge.ai.replies = [f.format("def x(:"), f.format("def x():\n    return 1")]
    job = ask(forge, h, pid, "yaz")
    assert "return 1" in job["result"]["files"][0]["content"] and "⚠️" not in job["result"]["assistant_message"]["content"]
    forge.ai.replies = [f.format("def x(:"), f.format("def y(:")]
    assert "⚠️" in ask(forge, h, pid, "yaz")["result"]["assistant_message"]["content"]


def test_quota_falls_back_to_free_models_only(forge, monkeypatch):
    monkeypatch.setenv("ALLOW_PAID", "1")
    h = signup(forge)
    pid = new_project(forge, h)
    forge.ai.replies = [429, 429, "yedekten geldi"]
    job = ask(forge, h, pid, "selam")
    assert job["result"]["assistant_message"]["content"] == "yedekten geldi"
    assert job["result"]["assistant_message"]["model"] == "GLM 5.3"
    forge.ai.requests.clear()
    forge.ai.replies = [429] * 20
    job = ask(forge, h, pid, "selam")
    assert job["status"] == "error" and "doldu" in job["error"]
    assert not any("anthropic" in url for url, _ in forge.ai.requests)


def test_busy_model_is_skipped_at_once_and_remembered(forge):
    h = signup(forge)
    pid = new_project(forge, h)
    forge.ai.replies = [503, "ikinci model"]
    job = ask(forge, h, pid, "selam")
    assert job["result"]["assistant_message"]["model"] == "Gemini 3.6 Flash" and len(forge.ai.requests) == 2
    ask(forge, h, pid, "naber")  # yoğun model hemen yeniden denenmez
    assert "gemini-3.6-flash" in forge.ai.requests[2][0]
    forge.ai.replies = [503] * 50
    assert "yoğun" in ask(forge, h, pid, "selam")["error"]


def test_silent_model_does_not_block(forge, monkeypatch):
    monkeypatch.setattr(llm, "FIRST_WAIT", .05)
    real, waits = llm._stream_one, []

    async def slow(client, m, messages, light=False):
        if m.key == "gemini-flash":
            waits.append(1)
            await asyncio.Event().wait()
        async for x in real(client, m, messages, light):
            yield x
    monkeypatch.setattr(llm, "_stream_one", slow)
    h = signup(forge)
    job = ask(forge, h, new_project(forge, h), "selam")
    assert job["result"]["assistant_message"]["content"] == "tamam" and waits == [1]


def test_silent_model_does_not_hold_the_answer(forge, monkeypatch):
    """Susan model beklenirken sıradaki de çağrılır; düşünen modelin üstüne yenisi çağrılmaz."""
    import asyncio
    monkeypatch.setattr(llm, "HEDGE_WAIT", .05)
    monkeypatch.setattr(llm, "FIRST_WAIT", 5)
    started, stopped = [], []

    async def fake(client, m, messages, light=False):
        started.append(m.key)
        try:
            if m.key == "gemini-flash":
                await asyncio.Event().wait()
            for _ in range(4):
                await asyncio.sleep(.03)
                yield ""
            await asyncio.sleep(.1)
            yield "mer"
            yield "haba"
        finally:
            if m.key == "gemini-flash":
                stopped.append(m.key)

    monkeypatch.setattr(llm, "_stream_one", fake)
    h = signup(forge)
    pid = new_project(forge, h)
    done = ask(forge, h, pid, "selam")["result"]["assistant_message"]
    assert (done["content"], done["model"]) == ("merhaba", "Gemini 3.6 Flash")
    assert started == ["gemini-flash", "gemini-flash-36"] and stopped == ["gemini-flash"]
    ask(forge, h, pid, "yine")
    assert started[2:] == ["gemini-flash-36"]  # susan model bir süre başa alınmaz


def test_model_that_breaks_midway_is_replaced(forge, monkeypatch):
    async def fake(client, m, messages, light=False):
        yield "yarım " if m.key == "gemini-flash" else "tam cevap"
        if m.key == "gemini-flash":
            raise llm._Try("stream")

    monkeypatch.setattr(llm, "_stream_one", fake)
    h = signup(forge)
    done = ask(forge, h, new_project(forge, h), "selam")["result"]["assistant_message"]
    assert (done["content"], done["model"]) == ("tam cevap", "Gemini 3.6 Flash")


def test_paid_models_hidden_by_default(forge):
    h = signup(forge)
    assert all(m["free"] for m in forge.get("/api/models", headers=h).json()["models"])
    assert forge.post("/api/projects", json={"model": "claude-opus"}, headers=h).status_code == 400


def test_bad_key_and_missing_key_messages(forge, monkeypatch):
    h = signup(forge)
    pid = new_project(forge, h)
    forge.ai.replies = [401] * 10
    assert "anahtarı geçersiz" in ask(forge, h, pid, "selam")["error"]
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    assert "GEMINI_API_KEY" in ask(forge, h, pid, "selam")["error"]


def test_image_goes_to_vision_model(forge):
    h = signup(forge)
    pid = new_project(forge, h)
    ask(forge, h, pid, "bu ne", image_base64="aGVsbG8=")
    url, body = forge.ai.requests[0]
    assert "googleapis" in url and body["messages"][-1]["parts"][1]["inline_data"] == {"mime_type": "image/jpeg", "data": "aGVsbG8="}
    r = forge.post(f"/api/projects/{pid}/messages", json={"content": "x", "image_base64": "data:text/html;base64,AAAA"}, headers=h)
    assert r.status_code == 400


def test_daily_limit(forge, monkeypatch):
    monkeypatch.setenv("DAILY_LIMIT", "2")
    h = signup(forge)
    pid = new_project(forge, h)
    ask(forge, h, pid, "1")
    ask(forge, h, pid, "2")
    assert forge.post(f"/api/projects/{pid}/messages", json={"content": "3"}, headers=h).status_code == 429
    assert forge.get("/api/me", headers=h).json()["used_today"] == 2
    assert forge.get(f"/api/projects/{pid}/job", headers=h).json()["job_id"] is None


def test_attachments_and_memory_reach_the_model(forge):
    h = signup(forge)
    pid = new_project(forge, h)
    forge.post("/api/memory", json={"content": "Flutter severim"}, headers=h)
    ask(forge, h, pid, "incele", attachments=[{"name": "not.txt", "content": "ek içeriği"}])
    ask(forge, h, pid, "devam")
    m = forge.ai.requests[1][1]["messages"]
    assert "Flutter severim" in m[0]["content"] and "ek içeriği" in m[1]["content"]
    assert "ek içeriği" not in forge.get(f"/api/projects/{pid}/messages", headers=h).text


def test_zip_download(forge):
    import io
    import zipfile
    h = signup(forge)
    pid = new_project(forge, h)
    assert forge.post(f"/api/projects/{pid}/zip", headers=h).status_code == 400
    forge.ai.replies = [SITE]
    ask(forge, h, pid, "Halı yıkama sitesi ığüşöç")
    assert forge.post(f"/api/projects/{pid}/zip").status_code == 401
    other = signup(forge, "b@x.com")
    assert forge.post(f"/api/projects/{pid}/zip", headers=other).status_code == 404
    link = forge.post(f"/api/projects/{pid}/zip", headers=h).json()
    assert link["name"] == "hali-yikama-sitesi-igusoc.zip"
    r = forge.get(link["path"])  # tarayıcı oturumsuz açar
    assert r.headers["content-type"] == "application/zip"
    z = zipfile.ZipFile(io.BytesIO(r.content))
    assert z.read("index.html").decode().strip() == "<h1>Merhaba</h1>" and len(z.namelist()) == 2
    token = link["path"].split("/")[3]
    server.ZIP_LINKS[token] = (*server.ZIP_LINKS[token][:2], 0)
    assert forge.get(link["path"]).status_code == 404


def test_project_kind(forge):
    h = signup(forge)
    pid = new_project(forge, h)
    assert forge.get("/api/projects", headers=h).json()[0]["kind"] == "chat"
    forge.ai.replies = [SITE]
    ask(forge, h, pid, "site")
    assert forge.get("/api/projects", headers=h).json()[0]["kind"] == "site"
    assert server.project_kind({"lib/main.dart", "web/index.html"}) == "mobile"
    assert server.project_kind({"main.py"}) == "code"


_REAL_CLIENT = httpx.AsyncClient
PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="


def upload(c, h, pid, name):
    r = c.post(f"/api/projects/{pid}/assets", json={"name": name, "data": PNG}, headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def test_images_become_project_files(forge):
    import io
    import zipfile
    h, other = signup(forge), signup(forge, "b@x.com")
    pid = new_project(forge, h)
    logo, photo = upload(forge, h, pid, "Nikfer Logo.png"), upload(forge, h, pid, "1000660342.png")
    assert [logo["path"], photo["path"]] == ["gorseller/nikfer-logo.png", "gorseller/resim.png"]
    assert upload(forge, h, pid, "nikfer logo.png")["path"] == "gorseller/nikfer-logo-2.png"
    assert forge.post(f"/api/projects/{pid}/assets", json={"data": "data:image/png;base64,PHN2Zz4="}, headers=h).status_code == 400
    assert forge.post(f"/api/projects/{pid}/assets", json={"data": PNG}, headers=other).status_code == 404
    assert forge.get(logo["url"]).headers["content-type"] == "image/png"

    forge.ai.replies = [SITE + "\n===FILE: gorseller/nikfer-logo.png===\n```\nsahte\n```\n===END FILE==="]
    done = ask(forge, h, pid, "logomu koy", image_ids=[logo["id"], photo["id"]])
    parts = forge.ai.requests[-1][1]["messages"][-1]["parts"]
    assert sum("inline_data" in p for p in parts) == 2
    assert "- gorseller/nikfer-logo.png" in parts[0]["text"] and parts[1]["text"] == "Attached image gorseller/nikfer-logo.png:"
    assert [f["path"] for f in done["result"]["files"]] == ["index.html", "README.md"]
    msg = forge.get(f"/api/projects/{pid}/messages", headers=h).json()[0]
    assert [i["path"] for i in msg["images"]] == ["gorseller/nikfer-logo.png", "gorseller/resim.png"]

    link = forge.post(f"/api/projects/{pid}/zip", headers=h).json()["path"]
    z = zipfile.ZipFile(io.BytesIO(forge.get(link).content))
    assert z.read("gorseller/nikfer-logo.png").startswith(b"\x89PNG")
    forge.delete(f"/api/projects/{pid}/assets/{photo['id']}", headers=h)
    assert len(forge.get(f"/api/projects/{pid}/assets", headers=h).json()) == 2
    forge.delete(f"/api/projects/{pid}", headers=h)
    assert forge.get(logo["url"]).status_code == 404


def test_messages_sent_while_writing_wait_in_line(forge, monkeypatch):
    import asyncio
    seen = []

    async def slow(client, m, messages, light=False):
        seen.append(messages)
        await asyncio.sleep(.25)
        yield f"cevap {len(seen)}"

    monkeypatch.setattr(llm, "_stream_one", slow)
    h = signup(forge)
    pid = new_project(forge, h)
    say = lambda text: forge.post(f"/api/projects/{pid}/messages", json={"content": text}, headers=h).json()
    first = say("bir")
    waiting = [say(x) for x in ("iki", "vazgeç", "üç")]
    assert not first["user_message"]["queued"] and all(w["user_message"]["queued"] for w in waiting)
    assert {w["job_id"] for w in waiting} == {first["job_id"]}
    assert forge.delete(f"/api/messages/{waiting[1]['user_message']['id']}", headers=h).status_code == 200
    assert forge.get("/api/me", headers=h).json()["used_today"] == 3

    def wait(job_id):
        for _ in range(300):
            job = forge.get(f"/api/jobs/{job_id}", headers=h).json()
            if job["status"] != "pending":
                return job
            time.sleep(.01)
        raise AssertionError("bitmedi")

    second = wait(first["job_id"])["next"]
    assert second and forge.get(f"/api/projects/{pid}/job", headers=h).json()["job_id"] == second
    assert wait(second)["next"] is None
    assert len(seen) == 2 and seen[1][-1]["content"].endswith("# USER MESSAGE\niki\n\nüç")
    assert "iki" not in str(seen[1][:-1]) and "iki" not in str(seen[0])
    texts = [m["content"] for m in forge.get(f"/api/projects/{pid}/messages", headers=h).json()]
    assert texts == ["bir", "cevap 1", "iki", "üç", "cevap 2"]
    assert forge.delete(f"/api/messages/{first['user_message']['id']}", headers=h).status_code == 409


PICTURE = """Halı fotoğrafın hazır.

===IMAGE: gorseller/hali.jpg | 1280x720===
A clean wool carpet in a bright living room, soft daylight
===END IMAGE===
"""


def test_picture_requests(forge, monkeypatch):
    import base64

    import draw
    calls = []
    status = [200]

    def cloud(req):
        calls.append(req)
        if status[0] != 200:
            return httpx.Response(status[0], text='{"errors":[{"message":"you have used up your daily free allocation of 10,000 neurons"}]}')
        return httpx.Response(200, json={"result": {"image": PNG.split(",")[1]}, "success": True})

    h = signup(forge)
    pid = new_project(forge, h)
    ask(forge, h, pid, "resim yap")
    assert "not connected" in forge.ai.requests[-1][1]["messages"][0]["content"]

    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "hesap")
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "anahtar")
    real = draw.draw

    async def through_cloud(*a):
        async with _REAL_CLIENT(transport=httpx.MockTransport(cloud)) as c:
            return await real(*a, client=c)

    monkeypatch.setattr(draw, "draw", through_cloud)
    forge.ai.replies = [PICTURE]
    done = ask(forge, h, pid, "bana halı resmi ver")["result"]["assistant_message"]
    assert "MAKING PICTURES" in forge.ai.requests[-1][1]["messages"][0]["content"]
    assert done["content"] == "Halı fotoğrafın hazır." and done["images"][0]["path"] == "gorseller/hali.jpg"
    sent = calls[0].content.decode()
    assert calls[0].url.path.endswith("/accounts/hesap/ai/run/@cf/black-forest-labs/flux-2-klein-4b")
    assert calls[0].headers["authorization"] == "Bearer anahtar" and "multipart/form-data" in calls[0].headers["content-type"]
    assert "wool carpet" in sent and "\r\n\r\n1280\r\n" in sent and "\r\n\r\n720\r\n" in sent
    first = done["images"][0]["url"]
    assert forge.get(first).content == base64.b64decode(PNG.split(",")[1])
    assert 'filename="hali.png"' in forge.get(first + "?indir=1").headers["content-disposition"]

    forge.ai.replies = [PICTURE]  # aynı ad: projede tek dosya kalır, eski mesajdaki resim kaybolmaz
    ask(forge, h, pid, "bir daha")
    assert len(forge.get(f"/api/projects/{pid}/assets", headers=h).json()) == 1
    assert forge.get(first).status_code == 200

    status[0] = 429
    forge.ai.replies = [PICTURE]
    done = ask(forge, h, pid, "bir tane daha")["result"]["assistant_message"]
    assert "ücretsiz resim hakkı doldu" in done["content"] and done["images"] == []


def test_cloudflare_backs_up_busy_google(forge, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    h = signup(forge)
    keys = lambda: [m["key"] for m in forge.get("/api/models", headers=h).json()["models"]]
    assert "gpt-oss" not in keys()
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "c")
    assert "gpt-oss" not in keys()  # hesap numarası da gerekli
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "hesap")
    assert keys() == ["gemini-flash", "gemini-flash-36", "gpt-oss", "glm-flash", "gemini-lite"]
    pid = new_project(forge, h)
    forge.ai.replies = [503, 503, 429, "merhaba"]
    done = ask(forge, h, pid, "selam")
    assert done["result"]["assistant_message"]["model"] == "GLM 4.7 Flash"
    url, body = forge.ai.requests[2]
    assert url == "https://api.cloudflare.com/client/v4/accounts/hesap/ai/v1/chat/completions"
    assert body["model"] == "@cf/openai/gpt-oss-120b" and body["max_tokens"] == 24000


def test_push_when_answer_is_ready(forge, monkeypatch):
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa

    import push
    pem = rsa.generate_private_key(public_exponent=65537, key_size=2048).private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()
    sent, gone = [], set()

    def google(req):
        if req.url.host == "oauth2.googleapis.com":
            return httpx.Response(200, json={"access_token": "erisim", "expires_in": 3600})
        body = json.loads(req.content)["message"]
        if body["token"] in gone:
            return httpx.Response(404, json={"error": {"status": "NOT_FOUND"}})
        sent.append((str(req.url), body))
        return httpx.Response(200, json={"name": "x"})

    monkeypatch.setattr(push, "httpx", type("H", (), {
        "AsyncClient": lambda **k: _REAL_CLIENT(transport=httpx.MockTransport(google))}))
    push._access.clear()
    h, other = signup(forge), signup(forge, "b@x.com")
    pid = new_project(forge, h)
    phone, old = "t" * 40, "e" * 40
    for t in (phone, old):
        assert forge.post("/api/push", json={"token": t}, headers=h).status_code == 200
    forge.post("/api/push", json={"token": "b" * 40}, headers=other)

    assert forge.post("/api/push/test", headers=h).status_code == 400 and not forge.get("/api/me", headers=h).json()["push"]
    ask(forge, h, pid, "anahtarsız da çalışır")
    monkeypatch.setenv("FIREBASE_SERVICE_ACCOUNT", "{bozuk")
    assert not push.ready()
    monkeypatch.setenv("FIREBASE_SERVICE_ACCOUNT", json.dumps({"project_id": "p1", "client_email": "s@p1", "private_key": pem}))
    assert forge.get("/api/me", headers=h).json()["push"]

    gone.add(old)
    forge.ai.replies = [SITE]
    ask(forge, h, pid, "site yap")
    time.sleep(.2)
    assert [m["token"] for _, m in sent] == [phone]  # başkasına ve silinmiş uygulamaya gitmez
    url, m = sent[0]
    assert url.endswith("/projects/p1/messages:send") and m["data"] == {"project_id": pid}
    assert m["notification"]["body"] == "Sayfan hazır, önizleyebilirsin."
    forge.ai.replies = [500] * 20
    ask(forge, h, pid, "hata")
    time.sleep(.2)
    assert sent[-1][1]["notification"]["body"].startswith("Cevap yarım kaldı.")
    assert forge.post("/api/push/test", headers=h).status_code == 200
    forge.post("/api/push/remove", json={"token": phone}, headers=h)
    assert forge.post("/api/push/test", headers=h).status_code == 502


def test_forge_learns_about_the_user(forge):
    h = signup(forge)
    pid = new_project(forge, h)
    forge.post("/api/memory", json={"content": "Emoji kullanma"}, headers=h)
    forge.ai.replies = ["""Not aldım.

===MEMORY: Firması Nikfer Halı Yıkama, Denizli===
===MEMORY: Telefonu 0535 894 54 64===
===MEMORY: Render şifresi 12345678==="""]
    done = ask(forge, h, pid, "Firmam Nikfer, telefon 0535 894 54 64, şifrem 12345678")["result"]["assistant_message"]
    assert done["content"] == "Not aldım." and [m["content"] for m in done["memories"]] == [
        "Firması Nikfer Halı Yıkama, Denizli", "Telefonu 0535 894 54 64"]
    notes = lambda: [m["content"] for m in forge.get("/api/memory", headers=h).json()]
    assert notes() == ["Emoji kullanma", "Firması Nikfer Halı Yıkama, Denizli", "Telefonu 0535 894 54 64"]

    # Aynısı yinelenmez, eskisi yenilenir; kullanıcının elle yazdığı (1) silinemez.
    forge.ai.replies = ["Tamam.\n===FORGET: 1===\n===FORGET: 3===\n===MEMORY: Telefonu 0532 000 00 01===\n===MEMORY: firması nikfer halı yıkama denizli==="]
    ask(forge, h, pid, "numaram değişti")
    system = forge.ai.requests[-1][1]["messages"][0]["content"]
    assert "3. Telefonu 0535 894 54 64" in system and "without being asked" in system
    assert notes() == ["Emoji kullanma", "Firması Nikfer Halı Yıkama, Denizli", "Telefonu 0532 000 00 01"]

    assert forge.patch("/api/me", json={"auto_memory": False}, headers=h).status_code == 200
    ask(forge, h, pid, "selam")
    assert "Only when the user explicitly asks" in forge.ai.requests[-1][1]["messages"][0]["content"]
    assert forge.get("/api/me", headers=h).json()["auto_memory"] is False


def test_old_requests_are_not_forgotten(forge, monkeypatch):
    monkeypatch.setattr(server, "MAX_HISTORY", 60)
    h = signup(forge)
    pid = new_project(forge, h)
    for text in ("Renkler mavi olsun", "Tül perde yazma", "a" * 80, "son istek"):
        ask(forge, h, pid, text)
    system = forge.ai.requests[-1][1]["messages"][0]["content"]
    assert "- Renkler mavi olsun\n- Tül perde yazma" in system


def test_broken_page_is_repaired(forge):
    h = signup(forge)
    pid = new_project(forge, h)
    bad = "Yaptım.\n===FILE: index.html===\n```html\n<button onclick=\"ekle()\">Ekle</button><script>function sil(){</script>\n```\n===END FILE==="
    good = "===FILE: index.html===\n```html\n<button onclick=\"ekle()\">Ekle</button><script>function ekle(){}</script>\n```\n===END FILE==="
    forge.ai.replies = [bad, good]
    done = ask(forge, h, pid, "defter yap")["result"]
    ask_again = forge.ai.requests[1][1]["messages"][-1]["content"]
    assert "ekle()" in ask_again and "does not parse" in ask_again
    assert "function ekle(){}" in done["files"][0]["content"] and "⚠️" not in done["assistant_message"]["content"]


def test_plan_is_shown_first(forge, monkeypatch):
    """Hızlı model önce ne yapılacağını söyler; asıl model o planı bilerek işe başlar."""
    monkeypatch.setattr(llm, "OPENING", True)
    calls, gate = [], {}

    async def fake(client, m, messages, light=False):
        calls.append((m.key, messages, light))
        if messages[0]["content"].startswith("You are the first voice"):
            for x in ("BUI", "LD\nHemen başlıyorum:\n- Mavi", " sayfa") if "yap" in str(messages[-1]["content"]) else ("CHAT",):
                yield x
        else:
            await asyncio.sleep(gate.get("wait", 0))
            yield SITE if "ALREADY SHOWN" in messages[0]["content"] else "Merhaba"

    monkeypatch.setattr(llm, "_stream_one", fake)
    h = signup(forge)
    pid = new_project(forge, h)
    gate["wait"] = .3
    job = forge.post(f"/api/projects/{pid}/messages", json={"content": "Mavi sayfa yap"}, headers=h).json()["job_id"]
    time.sleep(.12)
    now = forge.get(f"/api/jobs/{job}", headers=h).json()
    assert now["status"] == "pending" and now["partial"] == "Hemen başlıyorum:\n- Mavi sayfa"
    time.sleep(.5)
    done = forge.get(f"/api/jobs/{job}", headers=h).json()["result"]
    assert done["assistant_message"]["content"].startswith("Hemen başlıyorum:\n- Mavi sayfa\n\nTek sayfalık site yazdım.")
    assert "- Mavi sayfa" in calls[1][1][0]["content"] and calls[1][0] == "gemini-flash" and not calls[1][2]

    gate["wait"], calls[:] = 0, []
    assert ask(forge, h, pid, "selam")["result"]["assistant_message"]["content"] == "Merhaba"
    assert "index.html" in calls[0][1][0]["content"] and "<h1>" not in str(calls[0][1])  # açılışa kod gitmez
    assert calls[1][2]  # sohbette hafif düşünme

    async def broken(client, m, messages, light=False):
        if messages[0]["content"].startswith("You are the first voice"):
            yield "BUILD\nYarım"
            raise llm._Try("503")
        yield "Merhaba"
    monkeypatch.setattr(llm, "_stream_one", broken)
    assert ask(forge, h, pid, "yap")["result"]["assistant_message"]["content"] == "Merhaba"


def test_thinking_is_visible_to_the_server(forge):
    h = signup(forge)
    ask(forge, h, new_project(forge, h), "selam")
    assert forge.ai.requests[0][1]["generationConfig"] == {"thinkingConfig": {"includeThoughts": True}}


# ---- ayrıştırma
def test_paths_stay_inside_project():
    assert clean_path("/a/./b.py") == "a/b.py"
    assert clean_path("../../etc/passwd") is None
    assert clean_path("C:\\x") is None


def test_missing_end_marker_and_cut_file():
    text, files, broken = extract_files("Selam\n===FILE: a.js===\n```js\nlet a=1\n```\nSon söz\n===FILE: b.js===\n```js\nlet b=")
    assert files == [{"path": "a.js", "language": "js", "content": "let a=1\n"}]
    assert broken == ["b.js"] and "Son söz" in text


def test_stream_text_hides_code():
    assert visible_text("Plan\n===FILE: a.js===\n```js\nlet") == ("Plan", ["a.js"])


def test_local_check_of_pages():
    from protocol import local_check
    page = lambda body, path="index.html": [{"path": path, "content": body}]
    fine = """<link rel="stylesheet" href="stil.css"><img src="gorseller/logo.png"><a href="https://wa.me/90">W</a><a href="tel:0">T</a><a href="#ust">Ü</a>
    <button onclick="kaydet()">K</button><button onclick="document.body.remove()">X</button><form onsubmit="return gonder(event)"></form>
    <script type="application/ld+json">{"a":1}</script><script type="module">import x from "y"; await x</script>
    <script>const kaydet = () => { let a = b?.c ?? 1; el.innerHTML = `<img src="${yol}"><a href="yok.html">`; }; async function gonder(e){ await 1 }</script>"""
    assert local_check(page(fine), {"stil.css", "gorseller/logo.png"}) == []
    assert "stil.css" in local_check(page(fine), {"gorseller/logo.png"})[0]
    assert "hesapla" in local_check(page('<button onclick="hesapla()">'))[0]
    assert local_check(page('<button onclick="hesapla()">'), set(), "function hesapla(){}") == []
    assert "app.js" in local_check(page("let x = ;", "app.js"))[0]
    assert local_check(page('import a from "b"; export default a', "app.js")) == []
