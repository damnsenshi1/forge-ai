"""Yapay zekâ cevabındaki dosya blokları: ayıklama ve yerel denetim."""
from __future__ import annotations

import ast
import json
import re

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
    heads = [i for i in (partial.find("===FILE:"), partial.find("===IMAGE:")) if i >= 0]
    return (partial[: min(heads)] if heads else partial).strip(), paths


def local_check(files: list[dict]) -> list[str]:
    """Yapay zekâ harcamadan yakalanabilen hatalar."""
    problems = []
    for f in files:
        path, body = f["path"], f["content"]
        try:
            if path.endswith(".py"):
                ast.parse(body)
            elif path.endswith(".json") and "tsconfig" not in path and "jsconfig" not in path:
                json.loads(body)
        except (SyntaxError, ValueError) as e:
            problems.append(f"{path}: {e}")
    return problems
