/**
 * Forge — i18n module. Turkish default, English available.
 * All UI strings live here. AI-generated content mirrors the user's language.
 */
import { useEffect, useState } from "react";

import { storage } from "@/src/utils/storage";

export type Locale = "tr" | "en";

type Dict = Record<string, string>;

const tr: Dict = {
  "errors.noServer": "Sunucu adresi girilmemiş.",
  "errors.network": "Sunucuya ulaşılamadı. İnterneti ve sunucu adresini kontrol et.",
  "errors.jobLost": "Sunucu yeniden başladığı için cevap yarım kaldı. Tekrar gönder.",
  "login.title": "Forge'a giriş",
  "login.signupTitle": "Hesap aç",
  "login.email": "E-posta",
  "login.password": "Şifre",
  "login.passwordNew": "Şifre (en az 8 karakter)",
  "login.code": "Kayıt kodu",
  "login.server": "Sunucu adresi",
  "login.submit": "Giriş yap",
  "login.signup": "Hesap aç",
  "login.toSignup": "Hesabın yok mu? Hesap aç",
  "login.toLogin": "Hesabın var mı? Giriş yap",
  "login.waking": "Sunucu uyanıyor, bir dakika kadar sürebilir…",
  "chat.writing": "{file} yazılıyor…",
  "chat.more": "Yazı hazırlanıyor…",
  "common.confirmDelete": "Bu proje ve dosyaları kalıcı olarak silinsin mi?",
  "settings.free": "Ücretsiz",
  "settings.paid": "Ücretli",
  "settings.section.account": "HESAP",
  "settings.row.email": "E-posta",
  "settings.row.usage": "Bugünkü istek",
  "settings.row.server": "Sunucu",
  "settings.logout": "Çıkış yap",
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
  "chats.search": "Sohbetlerde ara…",
  "chats.archived": "Arşiv",
  "chats.active": "Aktif",
  "chats.archive": "Arşivle",
  "chats.unarchive": "Arşivden çıkar",
  "chats.deleteConfirm": "Bu sohbet kalıcı olarak silinsin mi?",
  "chats.noResults": "Sonuç bulunamadı.",
  "chats.noArchived": "Arşivlenmiş sohbet yok.",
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
  "chat.attachFile": "Dosya ekle",
  "chat.attachedFile": "Dosya eklendi",
  "chat.model": "Model",
  "chat.modelTitle": "AI Modeli Seç",
  "chat.files": "Dosyalar",
  "chat.filesTitle": "Proje Dosyaları",
  "chat.noFiles": "Henüz dosya yok.",

  // File viewer
  "file.copy": "Kopyala",
  "file.copied": "Kopyalandı",
  "file.lines": "{n} satır",
  "file.chars": "{n} karakter",
  "file.edit": "Düzenle",
  "file.save": "Kaydet",
  "file.saved": "Kaydedildi",
  "file.cancel": "Vazgeç",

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
  "settings.row.version": "Sürüm",
  "settings.row.language": "Arayüz Dili",
  "settings.row.languageHint": "Çoklu dil desteği aktiftir. TR ve EN.",
  "settings.about.body":
    "Forge — konuşma yoluyla yazılım üreten kişisel AI mühendis platformun. Fikrini anlat, mimari kurulsun, dosyalar yazılsın, proje büyümeye devam etsin.",
  "settings.section.memory": "AI HAFIZASI",
  "settings.memory.hint": "AI'nın seni hatırlamasını istediğin bilgiler. Her sohbette dikkate alınır.",
  "settings.memory.placeholder": "Örn: Ben Flutter geliştiricisiyim…",
  "settings.memory.add": "Ekle",
  "settings.memory.empty": "Henüz hafıza yok.",
};

const en: Dict = {
  "errors.noServer": "No server address set.",
  "errors.network": "Could not reach the server. Check your connection and the server address.",
  "errors.jobLost": "The server restarted and the reply was lost. Send it again.",
  "login.title": "Sign in to Forge",
  "login.signupTitle": "Create account",
  "login.email": "Email",
  "login.password": "Password",
  "login.passwordNew": "Password (8+ characters)",
  "login.code": "Signup code",
  "login.server": "Server address",
  "login.submit": "Sign in",
  "login.signup": "Create account",
  "login.toSignup": "No account? Create one",
  "login.toLogin": "Have an account? Sign in",
  "login.waking": "The server is waking up, this can take about a minute…",
  "chat.writing": "Writing {file}…",
  "chat.more": "Thinking…",
  "common.confirmDelete": "Delete this project and its files permanently?",
  "settings.free": "Free",
  "settings.paid": "Paid",
  "settings.section.account": "ACCOUNT",
  "settings.row.email": "Email",
  "settings.row.usage": "Requests today",
  "settings.row.server": "Server",
  "settings.logout": "Sign out",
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
  "chats.search": "Search chats…",
  "chats.archived": "Archived",
  "chats.active": "Active",
  "chats.archive": "Archive",
  "chats.unarchive": "Unarchive",
  "chats.deleteConfirm": "Delete this chat permanently?",
  "chats.noResults": "No results.",
  "chats.noArchived": "No archived chats.",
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
  "chat.attachFile": "Attach file",
  "chat.attachedFile": "File attached",
  "chat.model": "Model",
  "chat.modelTitle": "Select AI Model",
  "chat.files": "Files",
  "chat.filesTitle": "Project Files",
  "chat.noFiles": "No files yet.",

  "file.copy": "Copy",
  "file.copied": "Copied",
  "file.lines": "{n} lines",
  "file.chars": "{n} chars",
  "file.edit": "Edit",
  "file.save": "Save",
  "file.saved": "Saved",
  "file.cancel": "Cancel",

  "time.now": "just now",
  "time.secAgo": "{n}s ago",
  "time.minAgo": "{n}m ago",
  "time.hourAgo": "{n}h ago",
  "time.dayAgo": "{n}d ago",

  "settings.title": "Settings",
  "settings.section.model": "AI MODEL",
  "settings.section.language": "LANGUAGE",
  "settings.section.about": "ABOUT",
  "settings.row.version": "Version",
  "settings.row.language": "Interface Language",
  "settings.row.languageHint": "Multi-language is active. TR and EN.",
  "settings.about.body":
    "Forge — a personal AI software engineer platform that builds software through conversation. Describe an idea, get an architecture, receive files, keep evolving the project.",
  "settings.section.memory": "AI MEMORY",
  "settings.memory.hint": "Things you want the AI to remember about you. Applied in every chat.",
  "settings.memory.placeholder": "E.g.: I'm a Flutter developer…",
  "settings.memory.add": "Add",
  "settings.memory.empty": "No memories yet.",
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
  void storage.setItem("forge_locale", l);
  listeners.forEach((fn) => fn());
}

export async function restoreLocale() {
  const saved = await storage.getItem("forge_locale", null);
  if (saved === "tr" || saved === "en") setLocale(saved);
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
