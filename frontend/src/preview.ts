/** Projedeki dosyalardan tek parça, uygulama içinde açılabilen bir sayfa kurar. */
export type SiteFile = { path: string; content: string };
export type SiteImage = { path: string; url: string };
export type FrameMessage = { k: "nav" | "open" | "err"; v: string };

const HTML = /\.html?$/i;

/** Göreli adresi proje yoluna çevirir; dış adreslerde null döner. */
export function resolvePath(from: string, href: string): string | null {
  const clean = href.trim().split(/[?#]/)[0];
  if (!clean || /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(clean)) return null;
  const parts = clean.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const p of clean.split("/")) {
    if (p === "..") parts.pop();
    else if (p && p !== ".") parts.push(p);
  }
  let out = parts.join("/");
  try {
    out = decodeURIComponent(out);
  } catch {}
  return out;
}

const find = (files: SiteFile[], from: string, href: string): SiteFile | undefined => {
  const path = resolvePath(from, href);
  if (path === null) return undefined;
  const hit = files.find((f) => f.path === path);
  if (hit || !href.trim().startsWith("/")) return hit;
  // "/stil.css" gibi kök adresler, site bir alt klasördeyse oradan aranır.
  const dir = from.split("/").slice(0, -1).join("/");
  return files.find((f) => f.path === `${dir}/${path}`);
};

export function pagesOf(files: SiteFile[]): string[] {
  return files.map((f) => f.path).filter((p) => HTML.test(p)).sort((a, b) => {
    const rank = (p: string) => (/(^|\/)index\.html?$/i.test(p) ? 0 : 1) * 100 + p.split("/").length;
    return rank(a) - rank(b) || a.localeCompare(b);
  });
}

/** Sayfa içi bağlantının gittiği proje sayfası. */
export function pageFor(files: SiteFile[], from: string, href: string): string | null {
  const path = resolvePath(from, href);
  if (path === null) return null;
  const base = path.replace(/\/$/, "");
  const wanted = [path, `${base}.html`, base ? `${base}/index.html` : "index.html"];
  return pagesOf(files).find((p) => wanted.includes(p)) ?? null;
}

/** React/Vite gibi derlenmesi gereken projeler doğrudan açılamaz. */
export function needsBuild(files: SiteFile[], page: string): boolean {
  const html = files.find((f) => f.path === page)?.content ?? "";
  return /<script\b[^>]*\bsrc\s*=\s*["'][^"']+\.(tsx|ts|jsx|vue|svelte)["']/i.test(html);
}

const attr = (tag: string, name: string): string | null => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : null;
};

const HELPER = `<script>(function(){
var send=function(k,v){var m=JSON.stringify({k:k,v:String(v)});
if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(m);else if(window.parent!==window)window.parent.postMessage("forge:"+m,"*")};
window.addEventListener("error",function(e){if(e.message&&e.message!=="Script error.")send("err",e.message)});
window.addEventListener("unhandledrejection",function(e){send("err",(e.reason&&e.reason.message)||e.reason)});
window.open=function(u){if(u)send("open",u);return null};
document.addEventListener("click",function(e){if(e.defaultPrevented)return;
var a=e.target&&e.target.closest&&e.target.closest("a[href]");if(!a)return;var h=a.getAttribute("href").trim();
if(/^javascript:/i.test(h))return;e.preventDefault();
if(h.charAt(0)==="#"){var id=h.slice(1);try{id=decodeURIComponent(id)}catch(x){}
var t=id&&id!=="top"?document.getElementById(id):document.documentElement;if(t)t.scrollIntoView({behavior:"smooth"});return}
send(/^([a-z][a-z0-9+.-]*:|\\/\\/)/i.test(h)?"open":"nav",h)});
})();</script>`;

/** Sayfadaki resim yollarını sunucudaki tam adresleriyle değiştirir (HTML, CSS ve betik içinde). */
export function linkImages(html: string, images: SiteImage[]): string {
  for (const img of images) {
    const path = img.path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    html = html.replace(new RegExp(`(["'\`(=,]\\s*)(?:\\.{0,2}/)*${path}(?=["'\`)?#\\s,>])`, "g"), (_, before: string) => before + img.url);
  }
  return html;
}

export function buildPage(files: SiteFile[], page: string, desktop = false, images: SiteImage[] = []): string {
  let html = files.find((f) => f.path === page)?.content ?? "";
  const late: string[] = [];

  html = html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/stylesheet/i.test(attr(tag, "rel") ?? "")) return tag;
    const css = find(files, page, attr(tag, "href") ?? "");
    return css ? `<style>\n${css.content.replace(/<\/style/gi, "<\\/style")}\n</style>` : tag;
  });
  html = html.replace(/(<script\b[^>]*>)\s*<\/script\s*>/gi, (all, tag: string) => {
    const js = find(files, page, attr(tag, "src") ?? "");
    if (!js) return all;
    const type = attr(tag, "type");
    const code = `<script${type ? ` type="${type}"` : ""}>\n${js.content.replace(/<\/script/gi, "<\\/script")}\n</script>`;
    // defer, sayfa hazır olunca çalışır; içe gömülünce bu özellik kaybolur.
    if (!/\sdefer\b/i.test(tag)) return code;
    late.push(code);
    return "";
  });
  html = html.replace(/<(img|source)\b[^>]*>/gi, (tag) => {
    const src = attr(tag, "src");
    const svg = src && /\.svg$/i.test(src) ? find(files, page, src) : undefined;
    return svg && src ? tag.replace(src, () => `data:image/svg+xml,${encodeURIComponent(svg.content).replace(/'/g, "%27")}`) : tag;
  });
  html = linkImages(html, images);
  if (late.length) {
    const at = html.toLowerCase().lastIndexOf("</body>");
    const code = linkImages(late.join("\n"), images);
    html = at < 0 ? html + code : html.slice(0, at) + code + html.slice(at);
  }

  const viewport = `<meta name="viewport" content="width=${desktop ? "1280" : "device-width, initial-scale=1"}">`;
  let head = HELPER;
  if (desktop) html = html.replace(/<meta\b[^>]*name\s*=\s*["']?viewport[^>]*>/gi, "");
  if (desktop || !/name\s*=\s*["']?viewport/i.test(html)) head = viewport + head;
  if (/<head\b[^>]*>/i.test(html)) return html.replace(/<head\b[^>]*>/i, (m) => m + head);
  if (/<html\b[^>]*>/i.test(html)) return html.replace(/<html\b[^>]*>/i, (m) => `${m}<head>${head}</head>`);
  return /^\s*<!doctype[^>]*>/i.test(html)
    ? html.replace(/^\s*<!doctype[^>]*>/i, (m) => m + head)
    : `<!doctype html>${head}${html}`;
}

export function parseMessage(raw: unknown): FrameMessage | null {
  if (typeof raw !== "string") return null;
  try {
    const m = JSON.parse(raw.replace(/^forge:/, ""));
    return ["nav", "open", "err"].includes(m?.k) && typeof m.v === "string" ? { k: m.k, v: m.v.slice(0, 2000) } : null;
  } catch {
    return null;
  }
}

/** Yazılan sitenin telefonda açabileceği adres türleri. */
export const canOpen = (url: string): boolean => /^(https?:|tel:|mailto:|sms:|whatsapp:)/i.test(url);
