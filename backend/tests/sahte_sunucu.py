"""Uçtan uca denemeler için sunucu: sahte veritabanı ve sahte yapay zekâ, dışarıya hiç bağlanmaz.

python tests/sahte_sunucu.py  ->  http://localhost:8011   giriş: a@x.com, istediğin şifre
"""
import asyncio
import os
import re
import struct
import sys
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ.update(ALLOWED_EMAILS="a@x.com", CLOUDFLARE_ACCOUNT_ID="x", CLOUDFLARE_API_TOKEN="x", GEMINI_API_KEY="x", OPENROUTER_API_KEY="")

import uvicorn  # noqa: E402
from mongomock_motor import AsyncMongoMockClient  # noqa: E402

import draw  # noqa: E402
import llm  # noqa: E402
import server  # noqa: E402

CEVAP = """Siteyi hazırladım. **Üstte** adın ve arama düğmesi, altında hizmetlerin var.

- Telefona ve bilgisayara uyuyor
- Renkler `stil.css` dosyasında

===FILE: index.html===
```html
<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Nikfer</title><link rel="stylesheet" href="stil.css"><script src="app.js" defer></script></head>
<body><header><b>Nikfer Halı Yıkama</b><h1>Halınız kapınızdan alınır, tertemiz döner</h1><p>Denizli ve çevresinde servis</p><a class="btn" href="tel:+905358945464">0535 894 54 64</a></header>
<main><h2>Hizmetler</h2><ul id="h"></ul><p><a id="hk" href="hakkimizda.html">Hakkımızda</a> <a id="yok" href="yok.html">Yok</a> <button id="boz" onclick="olmayan()">Boz</button></p></main></body></html>
```
===END FILE===

===FILE: hakkimizda.html===
```html
<!doctype html><html lang="tr"><head><meta charset="utf-8"><link rel="stylesheet" href="stil.css"></head><body><main><h2>Hakkımızda</h2><p><a href="index.html">Geri</a></p></main></body></html>
```
===END FILE===

===FILE: stil.css===
```css
*{box-sizing:border-box;margin:0}body{font-family:sans-serif;color:#14323b;background:#fff}header{background:#0d4a57;color:#fff;padding:22px}h1{font-size:28px;line-height:1.15;margin:22px 0 10px}.btn{display:inline-block;margin-top:16px;background:#ffd15c;color:#22343a;padding:12px 18px;border-radius:10px;font-weight:700;text-decoration:none}main{padding:22px}ul{list-style:none;padding:0;margin:10px 0}li{padding:14px 0;border-bottom:1px solid #dfe8ea}
```
===END FILE===

===FILE: app.js===
```js
document.getElementById("h")&&["Halı yıkama","Koltuk yıkama","Stor ve zebra perde","Yorgan ve battaniye","Overlok ve saçak","Halı tamiri"].forEach(function(x){var l=document.createElement("li");l.textContent=x;document.getElementById("h").appendChild(l)});
```
===END FILE===

Sonraki adımda fiyat listesi ekleyebilirim.

===MEMORY: Firması halı yıkama yapıyor==="""


async def sahte(client, m, messages, light=False):
    if messages[0]["content"].startswith("You are the first voice"):
        await asyncio.sleep(0.5)
        yield "BUILD\nHemen başlıyorum:\n- Tek sayfalık site\n- Arama düğmesi ve hizmetler"
        return
    if "resim yap" in str(messages[-1]["content"]):
        yield "Resmini çizdim.\n\n===IMAGE: gorseller/manzara.jpg | 1280x720===\nA calm landscape\n===END IMAGE===\n"
        return
    # Yalnız ilk cevap yavaştır (araya mesaj girebilsin); düzeltme isteği ve sonrakiler hızlı.
    hiz = float(os.environ.pop("SAHTE_HIZ", "0.12"))
    # Projede resim varsa sayfaya gerçek yoluyla konur.
    resimler = re.findall(r"^- (gorseller/\S+)$", str(messages[-1]["content"]).replace("\\n", "\n"), re.M)
    etiket = "".join(f'<img class="logo" src="{r}" height="54">' for r in resimler[:2])
    cevap = CEVAP.replace("<header>", "<header>" + etiket)
    for i in range(0, len(cevap), 40):
        await asyncio.sleep(hiz)
        yield cevap[i:i + 40]


async def sahte_resim(prompt, width=1024, height=1024):
    """Kod kütüphanesiz düz renk PNG."""
    await asyncio.sleep(2)
    satir = b"".join(b"\0" + bytes((255 - y * 160 // height, 120 + y * 60 // height, 60 + y * 120 // height)) * width for y in range(height))

    def parca(tur, veri):
        return struct.pack(">I", len(veri)) + tur + veri + struct.pack(">I", zlib.crc32(tur + veri))
    return (b"\x89PNG\r\n\x1a\n" + parca(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + parca(b"IDAT", zlib.compress(satir)) + parca(b"IEND", b""))


draw.draw = sahte_resim
@server.app.get("/surum.json")
async def sahte_surum():
    return {"version": "9.9.9", "code": 999, "notes": "Deneme güncellemesi.",
            "url": "https://github.com/damnsenshi1/forge-ai/releases/download/v2.3.0-deneme.8/Forge-2.3.0.apk"}


server.db = AsyncMongoMockClient()["t"]
llm._stream_one = sahte
uvicorn.run(server.app, host="0.0.0.0", port=8011, log_level="info")
