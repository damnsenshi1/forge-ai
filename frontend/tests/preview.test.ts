import assert from "node:assert/strict";
import test from "node:test";

import { buildPage, canOpen, needsBuild, pageFor, pagesOf, parseMessage, resolvePath, linkImages } from "../src/preview.ts";

const files = [
  { path: "hakkimizda.html", content: "<p>Hakkımızda</p>" },
  {
    path: "index.html",
    content: `<!doctype html><html><head><meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="./css/stil.css"><link rel="stylesheet" href="https://x.com/a.css">
<script src="js/app.js" defer></script><script src="https://cdn.x.com/t.js"></script></head>
<body><img src="logo.svg"><a href="hakkimizda">Hakkımızda</a></body></html>`,
  },
  { path: "css/stil.css", content: "a{content:'$& $1'}" },
  { path: "js/app.js", content: "var s='</script>$&'" },
  { path: "logo.svg", content: "<svg viewBox='0 0 1 1'/>" },
];

test("yerel dosyalar sayfaya gömülür, dış adresler kalır", () => {
  const h = buildPage(files, "index.html");
  assert.ok(h.includes("a{content:'$& $1'}"));
  assert.ok(h.includes("var s='<\\/script>$&'"));
  assert.ok(h.indexOf("var s=") > h.indexOf("<img"), "defer betik sayfanın sonunda çalışır");
  assert.ok(h.includes("https://x.com/a.css") && h.includes("https://cdn.x.com/t.js"));
  assert.ok(h.includes("data:image/svg+xml,"));
  assert.ok(!h.includes('href="./css/stil.css"'));
});

test("bilgisayar görünümünde genişlik değişir", () => {
  const h = buildPage(files, "index.html", true);
  assert.equal(h.match(/name="viewport"/g)?.length, 1);
  assert.ok(h.includes("width=1280"));
});

test("başlıksız sayfa da açılır", () => {
  assert.ok(buildPage(files, "hakkimizda.html").startsWith("<!doctype html><meta"));
});

test("sayfalar ve bağlantılar", () => {
  assert.deepEqual(pagesOf(files), ["index.html", "hakkimizda.html"]);
  assert.equal(pageFor(files, "index.html", "hakkimizda"), "hakkimizda.html");
  assert.equal(pageFor(files, "hakkimizda.html", "/"), "index.html");
  assert.equal(pageFor(files, "index.html", "yok.html"), null);
  assert.equal(resolvePath("a/b.html", "../c.css?v=1"), "c.css");
  assert.equal(resolvePath("a.html", "//cdn.com/x.js"), null);
});

test("derleme isteyen proje ayırt edilir", () => {
  assert.ok(needsBuild([{ path: "index.html", content: '<script type="module" src="/src/main.tsx"></script>' }], "index.html"));
  assert.ok(!needsBuild(files, "index.html"));
});

test("proje resimleri her yerde bulunur", () => {
  const img = [{ path: "gorseller/logo.png", url: "https://s/api/asset/k" }, { path: "gorseller/logo-2.png", url: "https://s/api/asset/m" }];
  const h = linkImages(`<img src="gorseller/logo.png"><img src='./gorseller/logo-2.png'><img src=/gorseller/logo.png>
a{background:url(../gorseller/logo.png)} var x="gorseller/logo.png"; <p>gorseller/logo.png dosyası</p> <img src="baska/gorseller/logo.png">`, img);
  assert.equal(h.match(/asset\/k/g)?.length, 4);
  assert.equal(h.match(/asset\/m/g)?.length, 1);
  assert.ok(h.includes("<p>gorseller/logo.png dosyası") && h.includes("baska/gorseller/logo.png"));
  assert.ok(buildPage([{ path: "index.html", content: '<img src="gorseller/logo.png">' }], "index.html", false, img).includes("asset/k"));
});

test("sayfadan gelen mesajlar denetlenir", () => {
  assert.deepEqual(parseMessage('forge:{"k":"nav","v":"a.html"}'), { k: "nav", v: "a.html" });
  assert.equal(parseMessage('{"k":"kötü","v":"x"}'), null);
  assert.equal(parseMessage("bozuk"), null);
  assert.ok(canOpen("tel:+905358945464") && !canOpen("intent://x") && !canOpen("javascript:alert(1)"));
});
