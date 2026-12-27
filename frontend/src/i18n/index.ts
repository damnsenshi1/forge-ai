/**
 * Forge — i18n module. Turkish default, English available.
 * All UI strings live here. AI-generated content mirrors the user's language.
 */
import { useEffect, useState } from "react";

import { storage } from "@/src/utils/storage";

export type Locale = "tr" | "en";

type Dict = Record<string, string>;

const tr: Dict = {
  "errors.network": "Bağlanılamadı. İnternetini kontrol edip tekrar dene.",
  "errors.jobLost": "Sunucu yeniden başladığı için cevap yarım kaldı. Tekrar gönder.",
  "login.title": "Forge'a giriş",
  "login.email": "E-posta",
  "login.password": "Şifre",
  "login.submit": "Giriş yap",
  "login.first": "İlk girişinde yazdığın şifre hesabının şifresi olur.",
  "login.show": "Göster",
  "login.hide": "Gizle",
  "login.waking": "Forge uyanıyor, bir dakika kadar sürebilir…",
  "chat.writing": "{file} yazılıyor…",
  "common.confirmDelete": "Bu proje ve dosyaları kalıcı olarak silinsin mi?",
  "settings.free": "Ücretsiz",
  "settings.paid": "Ücretli",
  "settings.row.usage": "Bugünkü istek",
  "settings.logout": "Çıkış yap",
  // Brand & nav
  "nav.chats": "Sohbetler",
  "nav.settings": "Ayarlar",

  // Common
  "common.cancel": "İptal",
  "common.retry": "Tekrar Dene",
  "common.close": "Kapat",
  "common.delete": "Sil",
  "common.back": "Geri",

  // Errors
  "errors.sendFailed": "Mesaj gönderilemedi.",
  "errors.loadFailed": "Yüklenemedi.",
  "errors.generic": "Bir hata oluştu.",

  // Chats list
  "chats.title": "Sohbetler",
  "chats.new": "Yeni",
  "chats.stats": "{msgs} mesaj, {files} dosya",
  "chats.search": "Sohbetlerde ara",
  "chats.archived": "Arşiv",
  "chats.archive": "Arşivle",
  "chats.unarchive": "Arşivden çıkar",
  "chats.deleteConfirm": "“{title}” ve bütün dosyaları kalıcı olarak silinsin mi?",
  "chats.noResults": "Bu aramaya uyan sohbet yok.",
  "chats.noArchived": "Arşivlenmiş sohbet yok.",

  // Chat screen
  "chat.placeholder": "Değişiklik iste ya da soru sor…",
  "chat.validating": "Kod inceleniyor…",
  "chat.attach": "Görsel ekle",
  "chat.attachedImage": "Resim eklendi",
  "chat.removeImage": "Görseli kaldır",
  "chat.permissionDenied": "Galeriye erişim izni verilmedi.",
  "chat.filesCount": "{count} dosya oluşturuldu",
  "chat.startPrompt": "Ne yapmak istediğini yaz. Forge dosyaları yazar, sen önizleyip değişiklik istersin.",
  "chat.attachFile": "Dosya ekle",
  "chat.attachedFile": "Dosya eklendi",
  "chat.model": "Model",
  "chat.modelTitle": "Yapay zekâ modeli",
  "chat.files": "Dosyalar",
  "chat.filesTitle": "Proje dosyaları",
  "chat.noFiles": "Henüz dosya yok.",

  // File viewer
  "file.copy": "Kopyala",
  "file.copied": "Kopyalandı",
  "file.lines": "{n} satır",
  "file.edit": "Düzenle",
  "file.save": "Kaydet",
  "file.saved": "Kaydedildi",
  "file.cancel": "Vazgeç",

  // Time relative
  "time.now": "az önce",
  "time.minAgo": "{n} dk önce",
  "time.hourAgo": "{n} sa önce",
  "time.dayAgo": "{n} g önce",

  // Settings
  "settings.title": "Ayarlar",
  "settings.row.version": "Sürüm",
  "settings.row.language": "Dil",
  "settings.memory.hint": "Buraya yazdıklarını Forge her projede dikkate alır.",
  "settings.memory.placeholder": "Örn. firma adı, telefon, adres",
  "settings.memory.add": "Ekle",
  "settings.memory.empty": "Henüz bilgi eklemedin.",
  "nav.home": "Ana sayfa",
  "home.title": "Bugün ne yapalım?",
  "home.placeholder": "Halı yıkama firmam için tek sayfalık bir site yap…",
  "home.start": "Başla",
  "home.continue": "Kaldığın yer",
  "home.firm": "Firma sitesi",
  "home.firm.text": "Firmam için tek sayfalık bir tanıtım sitesi yap. Firma adı: ",
  "home.booking": "Randevu sayfası",
  "home.booking.text": "Müşterilerin WhatsApp'tan randevu isteyebileceği bir sayfa yap. İşletmem: ",
  "home.prices": "Fiyat listesi",
  "home.prices.text": "Telefondan rahat okunan bir fiyat listesi sayfası yap. Ürünler ve fiyatlar: ",
  "home.menu": "Kafe menüsü",
  "home.menu.text": "Kafem için karekodla açılacak bir menü sayfası yap. Kategoriler: ",
  "home.calc": "Hesap aracı",
  "home.calc.text": "Metrekare ve birim fiyat girince tutarı hesaplayan bir sayfa yap. ",
  "chats.msgs": "{msgs} mesaj",
  "chats.empty": "Henüz sohbet yok. Ne yapmak istediğini yaz, Forge başlasın.",
  "chats.archivedTitle": "Arşiv",
  "chats.showArchive": "Arşivi göster",
  "chats.hideArchive": "Arşivden çık",
  "chats.options": "Seçenekler",
  "group.today": "Bugün",
  "group.yesterday": "Dün",
  "group.week": "Bu hafta",
  "group.older": "Daha eski",
  "chat.thinking": "Düşünüyor…",
  "chat.seconds": "{n} sn",
  "chat.send": "Gönder",
  "chat.startTitle": "Projeyi anlat",
  "chat.moreFiles": "{n} dosya daha",
  "preview.open": "Önizle",
  "preview.phone": "Telefon görünümü",
  "preview.desktop": "Bilgisayar görünümü",
  "preview.reload": "Yenile",
  "preview.pages": "Sayfalar",
  "preview.none": "Bu projede açılabilecek bir sayfa yok. Sohbette “tek sayfalık site olarak yaz” diyebilirsin.",
  "preview.build": "Bu proje açılmadan önce derlenmesi gereken bir yapıda yazılmış. Sohbette “derleme gerektirmeyen düz HTML ile yaz” dersen burada açılır.",
  "preview.error": "Sayfada hata var: {text}",
  "preview.fix": "Düzelttir",
  "preview.fixText": "Önizlemede şu hata çıktı, düzelt: {text}",
  "preview.missing": "“{page}” sayfası henüz yazılmamış.",
  "zip.download": "ZIP indir",
  "zip.share": "ZIP paylaş",
  "zip.noShare": "Bu telefonda paylaşım açılamadı. ZIP indir'i dene.",
  "settings.account": "Hesabın",
  "settings.model": "Yeni projelerin modeli",
  "settings.app": "Uygulama",
  "settings.memory": "Forge hafızası",
  "settings.memory.count": "{n} bilgi",
  "model.gemini-flash": "En güçlü ücretsiz model",
  "model.gemini-flash-36": "Birincisi yoğunken iyi seçim",
  "model.glm": "Uzun kod için",
  "model.flint": "Yedek model",
  "model.gemini-lite": "En hızlısı, basit işler için",
  "chat.maxImages": "Bir mesaja en çok {n} resim ekleyebilirsin.",
  "chat.uploading": "Resimler yükleniyor…",
  "chat.queued": "Sırada, bu cevap bitince başlar",
  "chat.queueCancel": "Sıradan çıkar",
  "chat.placeholderBusy": "Forge yazarken de mesaj atabilirsin…",
  "chat.images": "Resimler",
  "chat.drawing": "Resim çiziliyor…",
  "chat.picture": "Forge'un çizdiği resim",
  "picture.save": "İndir",
  "picture.share": "Paylaş",
  "home.picture": "Resim",
  "home.picture.text": "Şöyle bir resim yap: ",
  "model.gpt-oss": "Google yoğunken iyi yedek",
  "model.glm-flash": "Hızlı yedek",
  "push.channel": "Cevap hazır",
  "push.row": "Bildirimler",
  "push.hint": "Cevap hazır olunca haber verir",
  "push.test": "Deneme bildirimi gönder",
  "push.sent": "Gönderildi, birazdan gelir",
  "push.denied": "Telefon izin vermiyor. Telefonun ayarlarından Forge için bildirimi aç.",
  "push.failed": "Bildirim kaydı yapılamadı. İnternetini kontrol edip tekrar dene.",
  "chat.by": "{model} yazdı",
  "update.title": "Forge {version} hazır",
  "update.ready": "Dokun, sohbetlerin olduğu gibi kalır.",
  "update.now": "Güncelle",
  "update.loading": "İndiriliyor, %{n}",
  "update.failed": "İndirilemedi. İnternetini kontrol et.",
  "memory.saved": "Hafızaya eklendi",
  "memory.undo": "Geri al",
  "memory.undone": "Hafızadan silindi",
  "memory.auto": "Kendiliğinden hatırla",
  "memory.autoHint": "Firman ve tercihlerin hakkında söylediklerini kendisi kaydeder. Şifre ve müşteri bilgisi kaydetmez.",
};

const en: Dict = {
  "errors.network": "Could not connect. Check your internet and try again.",
  "errors.jobLost": "The server restarted and the reply was lost. Send it again.",
  "login.title": "Sign in to Forge",
  "login.email": "Email",
  "login.password": "Password",
  "login.submit": "Sign in",
  "login.first": "The password you type the first time becomes your password.",
  "login.show": "Show",
  "login.hide": "Hide",
  "login.waking": "Forge is waking up, this can take about a minute…",
  "chat.writing": "Writing {file}…",
  "common.confirmDelete": "Delete this project and its files permanently?",
  "settings.free": "Free",
  "settings.paid": "Paid",
  "settings.row.usage": "Requests today",
  "settings.logout": "Sign out",
  "nav.chats": "Chats",
  "nav.settings": "Settings",

  "common.cancel": "Cancel",
  "common.retry": "Retry",
  "common.close": "Close",
  "common.delete": "Delete",
  "common.back": "Back",

  "errors.sendFailed": "Failed to send message.",
  "errors.loadFailed": "Failed to load.",
  "errors.generic": "Something went wrong.",

  "chats.title": "Chats",
  "chats.new": "New",
  "chats.stats": "{msgs} messages, {files} files",
  "chats.search": "Search chats",
  "chats.archived": "Archived",
  "chats.archive": "Archive",
  "chats.unarchive": "Unarchive",
  "chats.deleteConfirm": "Delete “{title}” and all its files permanently?",
  "chats.noResults": "No chat matches this search.",
  "chats.noArchived": "No archived chats.",

  "chat.placeholder": "Ask for a change or a question…",
  "chat.validating": "Reviewing code…",
  "chat.attach": "Attach image",
  "chat.attachedImage": "Image added",
  "chat.removeImage": "Remove image",
  "chat.permissionDenied": "Photo library permission denied.",
  "chat.filesCount": "{count} files generated",
  "chat.startPrompt": "Write what you want. Forge writes the files, you preview and ask for changes.",
  "chat.attachFile": "Attach file",
  "chat.attachedFile": "File attached",
  "chat.model": "Model",
  "chat.modelTitle": "AI model",
  "chat.files": "Files",
  "chat.filesTitle": "Project Files",
  "chat.noFiles": "No files yet.",

  "file.copy": "Copy",
  "file.copied": "Copied",
  "file.lines": "{n} lines",
  "file.edit": "Edit",
  "file.save": "Save",
  "file.saved": "Saved",
  "file.cancel": "Cancel",

  "time.now": "just now",
  "time.minAgo": "{n}m ago",
  "time.hourAgo": "{n}h ago",
  "time.dayAgo": "{n}d ago",

  "settings.title": "Settings",
  "settings.row.version": "Version",
  "settings.row.language": "Language",
  "settings.memory.hint": "Forge keeps these in mind in every project.",
  "settings.memory.placeholder": "E.g. business name, phone, address",
  "settings.memory.add": "Add",
  "settings.memory.empty": "Nothing added yet.",
  "nav.home": "Home",
  "home.title": "What shall we make today?",
  "home.placeholder": "Make a one-page site for my carpet cleaning business…",
  "home.start": "Start",
  "home.continue": "Pick up where you left off",
  "home.firm": "Business site",
  "home.firm.text": "Make a one-page site for my business. Business name: ",
  "home.booking": "Booking page",
  "home.booking.text": "Make a page where customers can request a booking over WhatsApp. My business: ",
  "home.prices": "Price list",
  "home.prices.text": "Make a price list page that reads well on a phone. Items and prices: ",
  "home.menu": "Café menu",
  "home.menu.text": "Make a menu page for my café, opened by QR code. Categories: ",
  "home.calc": "Calculator",
  "home.calc.text": "Make a page that works out the total from square metres and unit price. ",
  "chats.msgs": "{msgs} messages",
  "chats.empty": "No chats yet. Write what you want to make and Forge will start.",
  "chats.archivedTitle": "Archive",
  "chats.showArchive": "Show archive",
  "chats.hideArchive": "Leave archive",
  "chats.options": "Options",
  "group.today": "Today",
  "group.yesterday": "Yesterday",
  "group.week": "This week",
  "group.older": "Older",
  "chat.thinking": "Thinking…",
  "chat.seconds": "{n}s",
  "chat.send": "Send",
  "chat.startTitle": "Describe the project",
  "chat.moreFiles": "{n} more files",
  "preview.open": "Preview",
  "preview.phone": "Phone view",
  "preview.desktop": "Desktop view",
  "preview.reload": "Reload",
  "preview.pages": "Pages",
  "preview.none": "This project has no page to open. In the chat, ask for it as a one-page site.",
  "preview.build": "This project needs a build step. Ask in the chat for plain HTML and it will open here.",
  "preview.error": "The page has an error: {text}",
  "preview.fix": "Fix it",
  "preview.fixText": "The preview shows this error, fix it: {text}",
  "preview.missing": "“{page}” has not been written yet.",
  "zip.download": "Download ZIP",
  "zip.share": "Share ZIP",
  "zip.noShare": "Sharing is not available here. Try Download ZIP.",
  "settings.account": "Your account",
  "settings.model": "Model for new projects",
  "settings.app": "App",
  "settings.memory": "Forge memory",
  "settings.memory.count": "{n} notes",
  "model.gemini-flash": "Strongest free model",
  "model.gemini-flash-36": "Good when the first one is busy",
  "model.glm": "For long code",
  "model.flint": "Backup model",
  "model.gemini-lite": "Fastest, for simple work",
  "chat.maxImages": "You can add up to {n} images to a message.",
  "chat.uploading": "Uploading images…",
  "chat.queued": "In line, starts after this reply",
  "chat.queueCancel": "Remove from line",
  "chat.placeholderBusy": "You can write while Forge works…",
  "chat.images": "Images",
  "chat.drawing": "Drawing the picture…",
  "chat.picture": "Picture made by Forge",
  "picture.save": "Download",
  "picture.share": "Share",
  "home.picture": "Picture",
  "home.picture.text": "Make a picture of: ",
  "model.gpt-oss": "Good backup when Google is busy",
  "model.glm-flash": "Fast backup",
  "push.channel": "Reply ready",
  "push.row": "Notifications",
  "push.hint": "Tells you when a reply is ready",
  "push.test": "Send a test notification",
  "push.sent": "Sent, it will arrive shortly",
  "push.denied": "Your phone blocks it. Allow notifications for Forge in the phone settings.",
  "push.failed": "Could not register for notifications. Check your internet and try again.",
  "chat.by": "Written by {model}",
  "update.title": "Forge {version} is ready",
  "update.ready": "Tap to install. Your chats stay as they are.",
  "update.now": "Update",
  "update.loading": "Downloading, {n}%",
  "update.failed": "Download failed. Check your internet.",
  "memory.saved": "Added to memory",
  "memory.undo": "Undo",
  "memory.undone": "Removed from memory",
  "memory.auto": "Remember automatically",
  "memory.autoHint": "Saves what you say about your business and preferences. Never passwords or customer details.",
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
  if (diff < 60) return t("time.now");
  if (diff < 3600) return t("time.minAgo", { n: Math.floor(diff / 60) });
  if (diff < 86400) return t("time.hourAgo", { n: Math.floor(diff / 3600) });
  return t("time.dayAgo", { n: Math.floor(diff / 86400) });
}
