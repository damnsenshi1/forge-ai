/**
 * Forge — i18n module. Turkish default, English available.
 * All UI strings live here. AI-generated content mirrors the user's language.
 */
import { useEffect, useState } from "react";

export type Locale = "tr" | "en";

type Dict = Record<string, string>;

const tr: Dict = {
  // Brand & nav
  "brand.eyebrow": "FORGE",
  "brand.tagline": "AI Yazılım Mühendisin",
  "nav.chats": "Sohbetler",
  "nav.settings": "Ayarlar",

  // Common
  "common.cancel": "İptal",
  "common.retry": "Tekrar Dene",
  "common.close": "Kapat",
  "common.delete": "Sil",
  "common.copy": "Kopyala",
  "common.copied": "Kopyalandı",
  "common.send": "Gönder",
  "common.new": "Yeni",
  "common.back": "Geri",

  // Errors
  "errors.sendFailed": "Mesaj gönderilemedi.",
  "errors.loadFailed": "Yüklenemedi.",
  "errors.generic": "Bir hata oluştu.",

  // Chats list
  "chats.title": "Sohbetler",
  "chats.emptyTitle": "İlk projeni başlat",
  "chats.emptyBody":
    "AI'ya ne inşa etmek istediğini anlat. Kod, mimari, dosyalar — hepsini konuşarak üret.",
  "chats.new": "Yeni Proje",
  "chats.stats": "{msgs} mesaj · {files} dosya",
  "chats.suggestionsTitle": "Örnek istekler",
  "suggest.crm": "Bir CRM uygulaması yap",
  "suggest.api": "REST API oluştur",
  "suggest.portfolio": "Portfolyo sitesi yap",
  "suggest.flutter": "Flutter uygulaması yaz",
  "suggest.ecommerce": "E-ticaret sitesi kur",
  "suggest.auth": "Kimlik doğrulama ekle",

  // Chat screen
  "chat.placeholder": "AI'ya ne yapmasını istediğini yaz…",
  "chat.thinking": "Kod yazılıyor…",
  "chat.validating": "Kod inceleniyor…",
  "chat.attach": "Görsel ekle",
  "chat.attachedImage": "Görsel eklendi",
  "chat.removeImage": "Görseli kaldır",
  "chat.permissionDenied": "Galeriye erişim izni verilmedi.",
  "chat.filesCount": "{count} dosya oluşturuldu",
  "chat.viewFiles": "Dosyaları Aç",
  "chat.tapToOpen": "Dosyayı açmak için dokun",
  "chat.startPrompt": "Konuşarak proje geliştir. AI kodu senin için yazacak.",
  "chat.deletePrompt": "Bu projeyi sil?",

  // File viewer
  "file.copy": "Kopyala",
  "file.copied": "Kopyalandı",
  "file.lines": "{n} satır",
  "file.chars": "{n} karakter",

  // Time relative
  "time.now": "az önce",
  "time.secAgo": "{n} sn önce",
  "time.minAgo": "{n} dk önce",
  "time.hourAgo": "{n} sa önce",
  "time.dayAgo": "{n} g önce",

  // Settings
  "settings.title": "Ayarlar",
  "settings.section.model": "AI MODELİ",
  "settings.section.language": "DİL",
  "settings.section.about": "HAKKINDA",
  "settings.section.roadmap": "YOL HARİTASI",
  "settings.row.model": "Model",
  "settings.row.provider": "Sağlayıcı",
  "settings.row.runtime": "Çalışma Zamanı",
  "settings.row.version": "Sürüm",
  "settings.row.language": "Arayüz Dili",
  "settings.row.languageHint": "Çoklu dil desteği aktiftir. TR ve EN.",
  "settings.about.body":
    "Forge — konuşma yoluyla yazılım üreten kişisel AI mühendis platformun. Fikrini anlat, mimari kurulsun, dosyalar yazılsın, proje büyümeye devam etsin.",
  "settings.roadmap.p1": "Faz 1",
  "settings.roadmap.p1Title": "Sohbetli Kod Üretim MVP",
  "settings.roadmap.p2": "Faz 2",
  "settings.roadmap.p2Title": "Streaming · Kod Çalıştırma · Deploy",
  "settings.roadmap.p3": "Faz 3",
  "settings.roadmap.p3Title": "Multi-agent · Ses · Görsel Girdi",
  "settings.roadmap.p4": "Faz 4",
  "settings.roadmap.p4Title": "Ekip Çalışması · Plugin Sistemi",
  "settings.shipping": "YAYINDA",
  "settings.aiModelValue": "Claude Sonnet 4.5",
  "settings.providerValue": "Anthropic",
  "settings.runtimeValue": "FastAPI + MongoDB",
  "settings.versionValue": "1.0.0 · Faz 1",
};

const en: Dict = {
  "brand.eyebrow": "FORGE",
  "brand.tagline": "Your AI Software Engineer",
  "nav.chats": "Chats",
  "nav.settings": "Settings",

  "common.cancel": "Cancel",
  "common.retry": "Retry",
  "common.close": "Close",
  "common.delete": "Delete",
  "common.copy": "Copy",
  "common.copied": "Copied",
  "common.send": "Send",
  "common.new": "New",
  "common.back": "Back",

  "errors.sendFailed": "Failed to send message.",
  "errors.loadFailed": "Failed to load.",
  "errors.generic": "Something went wrong.",

  "chats.title": "Chats",
  "chats.emptyTitle": "Start your first project",
  "chats.emptyBody":
    "Tell the AI what to build. Code, architecture, files — all generated through conversation.",
  "chats.new": "New Project",
  "chats.stats": "{msgs} messages · {files} files",
  "chats.suggestionsTitle": "Example prompts",
  "suggest.crm": "Build a CRM app",
  "suggest.api": "Create a REST API",
  "suggest.portfolio": "Build a portfolio site",
  "suggest.flutter": "Write a Flutter app",
  "suggest.ecommerce": "Set up an e-commerce site",
  "suggest.auth": "Add authentication",

  "chat.placeholder": "Tell the AI what to build…",
  "chat.thinking": "Writing code…",
  "chat.validating": "Reviewing code…",
  "chat.attach": "Attach image",
  "chat.attachedImage": "Image attached",
  "chat.removeImage": "Remove image",
  "chat.permissionDenied": "Photo library permission denied.",
  "chat.filesCount": "{count} files generated",
  "chat.viewFiles": "Open files",
  "chat.tapToOpen": "Tap to open",
  "chat.startPrompt": "Grow this project through conversation. The AI writes the code.",
  "chat.deletePrompt": "Delete this project?",

  "file.copy": "Copy",
  "file.copied": "Copied",
  "file.lines": "{n} lines",
  "file.chars": "{n} chars",

  "time.now": "just now",
  "time.secAgo": "{n}s ago",
  "time.minAgo": "{n}m ago",
  "time.hourAgo": "{n}h ago",
  "time.dayAgo": "{n}d ago",

  "settings.title": "Settings",
  "settings.section.model": "AI MODEL",
  "settings.section.language": "LANGUAGE",
  "settings.section.about": "ABOUT",
  "settings.section.roadmap": "ROADMAP",
  "settings.row.model": "Model",
  "settings.row.provider": "Provider",
  "settings.row.runtime": "Runtime",
  "settings.row.version": "Version",
  "settings.row.language": "Interface Language",
  "settings.row.languageHint": "Multi-language is active. TR and EN.",
  "settings.about.body":
    "Forge — a personal AI software engineer platform that builds software through conversation. Describe an idea, get an architecture, receive files, keep evolving the project.",
  "settings.roadmap.p1": "Phase 1",
  "settings.roadmap.p1Title": "Conversational Code Generation MVP",
  "settings.roadmap.p2": "Phase 2",
  "settings.roadmap.p2Title": "Streaming · Code Execution · Deploy",
  "settings.roadmap.p3": "Phase 3",
  "settings.roadmap.p3Title": "Multi-agent · Voice · Image Input",
  "settings.roadmap.p4": "Phase 4",
  "settings.roadmap.p4Title": "Team Collaboration · Plugin System",
  "settings.shipping": "SHIPPING",
  "settings.aiModelValue": "Claude Sonnet 4.5",
  "settings.providerValue": "Anthropic",
  "settings.runtimeValue": "FastAPI + MongoDB",
  "settings.versionValue": "1.0.0 · Phase 1",
};

const dicts: Record<Locale, Dict> = { tr, en };

let currentLocale: Locale = "tr";
const listeners = new Set<() => void>();

export function getLocale(): Locale {
  return currentLocale;
}

export function setLocale(l: Locale) {
  if (l === currentLocale) return;
  currentLocale = l;
  listeners.forEach((fn) => fn());
}

export function t(key: string, params?: Record<string, string | number>): string {
  const raw = dicts[currentLocale][key] ?? dicts.en[key] ?? key;
  if (!params) return raw;
  return raw.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? ""));
}

export function useLocale(): [Locale, (l: Locale) => void] {
  const [, tick] = useState(0);
  useEffect(() => {
    const fn = () => tick((n) => n + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return [currentLocale, setLocale];
}

/** Turkish/English relative time formatter. */
export function relativeTime(iso: string): string {
  const now = Date.now();
  const at = new Date(iso).getTime();
  const diff = Math.max(1, Math.floor((now - at) / 1000));
  if (diff < 10) return t("time.now");
  if (diff < 60) return t("time.secAgo", { n: diff });
  if (diff < 3600) return t("time.minAgo", { n: Math.floor(diff / 60) });
  if (diff < 86400) return t("time.hourAgo", { n: Math.floor(diff / 3600) });
  return t("time.dayAgo", { n: Math.floor(diff / 86400) });
}
