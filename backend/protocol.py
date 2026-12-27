"""Yapay zekâ cevabındaki dosya blokları: ayıklama ve yerel denetim."""
from __future__ import annotations

import ast
import json
import re

import quickjs

HEAD_RE = re.compile(r"^===FILE:\s*(?P<path>[^\n=]+?)\s*===[ \t]*$", re.MULTILINE)
END_RE = re.compile(r"^===END FILE===[ \t]*$", re.MULTILINE)
IMAGE_RE = re.compile(r"^===IMAGE:\s*(?P<path>[^\n|=]+?)\s*(?:\|\s*(?P<w>\d+)\s*[xX×]\s*(?P<h>\d+)\s*)?===[ \t]*\n(?P<prompt>.*?)^===END IMAGE===[ \t]*$",
                      re.MULTILINE | re.DOTALL)
FENCE_RE = re.compile(r"\A\s*(?P<fence>`{3,})(?P<lang>[\w+.#-]*)[^\n]*\n(?P<body>.*)\Z", re.DOTALL)


def clean_path(raw: str) -> str | None:
    """Proje içinde kalan sade yol; dışarı çıkan yol kabul edilmez."""
    parts = [p for p in raw.strip().strip("`").replace("\\", "/").split("/") if p not in ("", ".")]
    if not parts or ".." in parts or ":" in parts[0]:
        return None
    return "/".join(parts)[:300]


def extract_images(raw: str) -> tuple[str, list[dict]]:
    """Cevabı (resim blokları çıkarılmış cevap, çizilecek resimler) olarak ayırır."""
    images: dict[str, dict] = {}
    for m in IMAGE_RE.finditer(raw):
        path = clean_path(m["path"])
        prompt = " ".join(m["prompt"].strip().strip("`").split())
        if not path or not prompt:
            continue
        if not re.search(r"\.(jpe?g|png|webp)$", path, re.IGNORECASE):
            path += ".jpg"
        images[path] = {"path": path, "prompt": prompt, "width": int(m["w"] or 1024), "height": int(m["h"] or 1024)}
    return IMAGE_RE.sub("", raw), list(images.values())


def _split_block(block: str, closed: bool) -> tuple[str, str, str, bool]:
    """(dil, içerik, bloktan sonra kalan yazı, tamam mı)"""
    m = FENCE_RE.match(block)
    if not m:
        return "plaintext", block.strip("\n") + "\n", "", closed
    fence, body = m["fence"], m["body"]
    ends = [e for e in re.finditer(rf"^{fence}[ \t]*$", body, re.MULTILINE)]
    lang = (m["lang"] or "plaintext").lower()
    if not ends:
        return lang, body, "", False
    # Bitiş işareti varsa son çit dosyanın sonudur (README içindeki kod blokları
    # dosyayı erken kapatmaz). İşaret yoksa ilk kapanış alınır.
    end = ends[-1] if closed else ends[0]
    return lang, body[: end.start()], "" if closed else body[end.end():], True


def extract_files(raw: str) -> tuple[str, list[dict], list[str]]:
    """Cevabı (yazı, dosyalar, yarım kalan yollar) olarak ayırır."""
    heads = list(HEAD_RE.finditer(raw))
    if not heads:
        return raw.strip(), [], []
    prose = [raw[: heads[0].start()]]
    files: dict[str, dict] = {}
    broken: list[str] = []
    for i, h in enumerate(heads):
        chunk = raw[h.end(): heads[i + 1].start() if i + 1 < len(heads) else len(raw)]
        end = END_RE.search(chunk)
        lang, body, rest, ok = _split_block(chunk[: end.start()] if end else chunk, bool(end))
        prose.append(chunk[end.end():] if end else rest)
        path = clean_path(h["path"])
        if not path:
            continue
        if not ok:
            broken.append(path)
            continue
        files[path] = {"path": path, "language": lang, "content": body}
    text = re.sub(r"\n{3,}", "\n\n", "\n\n".join(p.strip() for p in prose if p.strip())).strip()
    return text, list(files.values()), [p for p in broken if p not in files]


def visible_text(partial: str) -> tuple[str, list[str]]:
    """Akış sürerken gösterilecek yazı ve o ana dek başlanan dosyalar."""
    paths = [p for p in (clean_path(h["path"]) for h in HEAD_RE.finditer(partial)) if p]
    heads = [i for i in (partial.find(x) for x in ("===FILE:", "===IMAGE:", "===MEMORY:", "===FORGET:", "===DELETE:")) if i >= 0]
    return (partial[: min(heads)] if heads else partial).strip(), paths


def _script_error(code: str) -> str | None:
    """JavaScript'i çalıştırmadan yalnız yazımını denetler."""
    try:
        ctx = quickjs.Context()
        ctx.set_memory_limit(64_000_000)
        ctx.set_time_limit(2)
        ctx.set("__kod", code)
        ctx.eval("new Function(__kod); 0")
    except quickjs.JSException as e:
        text = str(e).strip().splitlines()[0]
        return text if "SyntaxError" in text else None
    return None


SCRIPT_RE = re.compile(r"<script\b([^>]*)>(.*?)</script\s*>", re.DOTALL | re.IGNORECASE)
LOCAL_RE = re.compile(r"""<(?:script|img|link|a|source)\b[^>]*?\b(?:src|href)\s*=\s*["']([^"'#?]+)""", re.IGNORECASE)
CALL_RE = re.compile(r"""\bon(?:click|submit|change|input)\s*=\s*["']\s*(?:return\s+)?([A-Za-z_$][\w$]*)\s*\(""")
BUILTIN = {"alert", "confirm", "history", "location", "window", "document", "event", "this", "if", "print", "open", "close", "scrollTo", "fetch"}


def _page_problems(path: str, html: str, present: set[str], scripts: str) -> list[str]:
    out = []
    code = ""
    for attrs, body in SCRIPT_RE.findall(html):
        if "src=" in attrs.lower() or not body.strip() or re.search(r"type\s*=\s*[\"'](?!module|text/javascript)", attrs, re.IGNORECASE):
            continue
        code += body + "\n"
        if "module" not in attrs and (error := _script_error(body)):
            out.append(f"{path}: the inline script does not parse: {error}")
    everything = code + scripts
    for name in sorted(set(CALL_RE.findall(html)) - BUILTIN):
        if not re.search(rf"(?:function\s+{re.escape(name)}\b|\b{re.escape(name)}\s*[=:]|\b{re.escape(name)}\s*\([^)]*\)\s*\{{)", everything):
            out.append(f"{path}: a button calls {name}() but this function is not defined anywhere")
    folder = path.rsplit("/", 1)[0] + "/" if "/" in path else ""
    for ref in sorted(set(LOCAL_RE.findall(SCRIPT_RE.sub(lambda m: f"<script{m[1]}>", html)))):
        if re.match(r"[a-z][a-z0-9+.-]*:|//", ref, re.IGNORECASE) or "${" in ref or not re.search(r"\.\w{2,5}$", ref):
            continue
        parts: list[str] = [] if ref.startswith("/") else folder.split("/")[:-1]
        for x in ref.split("/"):
            if x == "..":
                parts = parts[:-1]
            elif x not in ("", "."):
                parts.append(x)
        if "/".join(parts) not in present:
            out.append(f"{path}: it uses {ref} but that file does not exist in the project")
    return out


def local_check(files: list[dict], present: set[str] | None = None, scripts: str = "") -> list[str]:
    """Yapay zekâ harcamadan yakalanabilen hatalar. `present` projedeki diğer dosyalardır."""
    problems = []
    have = (present or set()) | {f["path"] for f in files}
    scripts += "\n" + "\n".join(f["content"] for f in files if f["path"].endswith((".js", ".html")))
    for f in files:
        path, body = f["path"], f["content"]
        try:
            if path.endswith(".py"):
                ast.parse(body)
            elif path.endswith(".json") and "tsconfig" not in path and "jsconfig" not in path:
                json.loads(body)
        except (SyntaxError, ValueError) as e:
            problems.append(f"{path}: {e}")
        if path.endswith(".js") and not re.search(r"^\s*(?:import|export)\b", body, re.MULTILINE) and (error := _script_error(body)):
            problems.append(f"{path}: does not parse: {error}")
        if path.endswith((".html", ".htm")):
            problems += _page_problems(path, body, have, scripts)
    return problems
