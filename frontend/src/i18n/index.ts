/**
 * Cofounder OS — i18n module.
 * Simple, dependency-free, and ready for a runtime language switcher.
 * All UI strings live here. AI-generated content is localized on the backend.
 */
import { useEffect, useState } from "react";

export type Locale = "tr" | "en";

type Dict = Record<string, string>;

const tr: Dict = {
  // ---------- Brand & nav
  "brand.eyebrow": "COFOUNDER OS",
  "nav.ventures": "Girişimler",
  "nav.journal": "Günlük",
  "nav.insights": "Analiz",
  "nav.settings": "Ayarlar",

  // ---------- Common
  "common.cancel": "İptal",
  "common.name": "İSİM",
  "common.idea": "FİKİR",
  "common.stage": "AŞAMA",
  "common.retry": "Tekrar Dene",
  "common.close": "Kapat",

  // ---------- Errors
  "errors.bothRequired": "İki alan da zorunludur.",
  "errors.createFailed": "Oluşturulamadı.",
  "errors.logFailed": "Kaydedilemedi.",
  "errors.generic": "Bir hata oluştu.",
  "errors.generateFailed": "Üretim başarısız.",

  // ---------- Stages
  "stages.ideation": "Fikir",
  "stages.prototype": "Prototip",
  "stages.beta": "Beta",
  "stages.launched": "Yayında",

  // ---------- Ventures screen
  "ventures.title": "Girişimler",
  "ventures.activeCount": "{count} aktif",
  "ventures.emptyTitle": "İlk girişimini başlat",
  "ventures.emptyBody":
    "Bir fikir gir. AI kurucu ortağın sana aşamalı yol haritası, PMF skoru, savunma hendekleri, büyüme döngüleri ve pre-mortem üretir.",
  "ventures.startVenture": "Girişimi Başlat",
  "ventures.new": "Yeni Girişim",
  "ventures.newSubtitle":
    "Bir isim ve fikri tek cümleyle yaz. Gerisini AI tamamlayacak.",
  "ventures.namePlaceholder": "ör. Cofounder OS",
  "ventures.ideaPlaceholder": "AI teknik kurucu ortak gibi çalışan bir mobil uygulama…",
  "ventures.create": "Girişimi Oluştur",
  "ventures.updated": "Güncellendi {time}",

  // ---------- Time relative
  "time.secAgo": "{n} sn önce",
  "time.minAgo": "{n} dk önce",
  "time.hourAgo": "{n} sa önce",
  "time.dayAgo": "{n} g önce",

  // ---------- Journal
  "journal.eyebrow": "KARARLAR",
  "journal.title": "Günlük",
  "journal.log": "Kaydet",
  "journal.filter.all": "Tümü",
  "journal.filter.type1": "Tip 1 · Geri Alınamaz",
  "journal.filter.type2": "Tip 2 · Geri Alınabilir",
  "journal.type1Badge": "TİP 1 · GERİ ALINAMAZ",
  "journal.type2Badge": "TİP 2 · GERİ ALINABİLİR",
  "journal.critiqueLabel": "KURUCU ORTAK ELEŞTİRİSİ",
  "journal.emptyTitle": "Henüz karar yok",
  "journal.emptyBody":
    "İlk Tip 1 veya Tip 2 kararını kaydet. AI kör noktaları sana gösterecek.",
  "journal.sheetTitle": "Karar Kaydet",
  "journal.sheetSubtitle":
    "Geri alınabilirliğe göre sınıflandır. Tip 2 kararları hızlı almak gerekir.",
  "journal.decisionField": "KARAR",
  "journal.decisionPlaceholder": "ör. Ödeme sistemini Stripe'tan Paddle'a taşı",
  "journal.contextField": "BAĞLAM",
  "journal.contextPlaceholder": "Neden şimdi? Ödünleşimler neler?",
  "journal.typeField": "TİP",
  "journal.type1Short": "Tip 1",
  "journal.type2Short": "Tip 2",
  "journal.type1Sub": "Geri Alınamaz",
  "journal.type2Sub": "Geri Alınabilir",
  "journal.submit": "Kaydet & Eleştir",

  // ---------- Insights
  "insights.eyebrow": "İZLENEBİLİRLİK",
  "insights.title": "Analiz",
  "insights.pmfLabel": "ORTALAMA PMF SKORU",
  "insights.of100": "/ 100",
  "insights.pmfHint":
    "Superhuman %40 eşiği işaretlidir. Üstündeyse → kategori-belirleyici çizgi.",
  "insights.note":
    "Yüksek Tip 2 hızı ve yükselen ortalama PMF en sağlıklı kurucu sinyalidir. Tip 1 sayısı düşük kalmalıdır.",
  "kpi.ventures": "GİRİŞİMLER",
  "kpi.artifacts": "ÇIKTILAR",
  "kpi.decisions": "KARARLAR",
  "kpi.type1": "TİP 1",
  "kpi.type2": "TİP 2",
  "kpi.velocity": "HIZ",

  // ---------- Settings
  "settings.title": "Ayarlar",
  "settings.section.core": "ÇEKİRDEK",
  "settings.section.constitution": "ANAYASA",
  "settings.section.roadmap": "YOL HARİTASI",
  "settings.section.language": "DİL",
  "settings.row.aiModel": "AI Modeli",
  "settings.row.runtime": "Çalışma Zamanı",
  "settings.row.version": "Sürüm",
  "settings.row.language": "Arayüz Dili",
  "settings.row.languageValue": "Türkçe",
  "settings.row.languageHint": "Çoklu dil desteği yakında",
  "settings.constitution":
    "Cofounder OS, Sürüm 11 Anayasası altında çalışır: Default-Alive birim ekonomi, 10x savunma hendekleri, ilk-ilkeler ile düşünme, Stripe/Linear/Apple işçiliği. AI çıktıları bu standartlarda tutulur.",
  "settings.roadmap.p1": "Faz 1",
  "settings.roadmap.p1Title": "Bilişsel Çekirdek MVP",
  "settings.roadmap.p2": "Faz 2",
  "settings.roadmap.p2Title": "Strateji Motorları · Pre-mortem + Büyüme Döngüleri",
  "settings.roadmap.p3": "Faz 3",
  "settings.roadmap.p3Title": "Yönetişim · Auth + Bulut Senkron + Paylaşım",
  "settings.roadmap.p4": "Faz 4",
  "settings.roadmap.p4Title": "Otonom Ops · Streaming + A/B + Telemetri",
  "settings.shipping": "YAYINDA",
  "settings.aiModelValue": "Claude Sonnet 4.5",
  "settings.runtimeValue": "FastAPI + MongoDB",
  "settings.versionValue": "1.0.0 · Faz 1",

  // ---------- Workspace
  "workspace.eyebrow": "GİRİŞİM",
  "workspace.ideaLabel": "FİKİR",
  "workspace.tab.plan": "Plan",
  "workspace.tab.pmf": "PMF",
  "workspace.tab.moat": "Hendek",
  "workspace.tab.premortem": "Pre-mortem",
  "workspace.tab.growth": "Büyüme",
  "workspace.generate": "Üret",
  "workspace.regenerate": "Yeniden Üret",
  "workspace.reasoning": "Düşünüyor…",

  "workspace.empty.plan.title": "Yol haritası üret",
  "workspace.empty.plan.body":
    "4–5 fazlık bir yol haritası: görevler, başarı metrikleri ve durdurma kriterleri ile.",
  "workspace.empty.pmf.title": "Ürün-pazar uyumunu skorla",
  "workspace.empty.pmf.body":
    "Superhuman %40 çerçevesiyle sinyal analizi ve sonraki deney önerileri.",
  "workspace.empty.moat.title": "10x hendek matrisi tasarla",
  "workspace.empty.moat.body":
    "Ağ etkileri, veri döngüsü, geçiş maliyetleri ve maliyet ölçeklenmesini sırala.",
  "workspace.empty.premortem.title": "Pre-mortem çalıştır",
  "workspace.empty.premortem.body":
    "Girişimin başarısız olduğunu varsay. En kritik başarısızlık modlarını ve önlemleri belirle.",
  "workspace.empty.growth.title": "Büyüme döngüleri tasarla",
  "workspace.empty.growth.body":
    "Kendini besleyen viral, içerik veya elde tutma döngüleri, beklenen k-faktör ile.",

  "workspace.section.northStar": "KUZEY YILDIZI",
  "workspace.section.killCriteria": "DURDURMA KRİTERLERİ",
  "workspace.section.pmfLabel": "PMF SKORU",
  "workspace.section.signalBreakdown": "SİNYAL DAĞILIMI",
  "workspace.section.topRisks": "EN ÖNEMLİ RİSKLER",
  "workspace.section.nextExperiments": "SONRAKİ DENEYLER",
  "workspace.section.verdict": "YARGI",
  "workspace.section.prioritize": "ÖNCELİKLENDİR",
  "workspace.section.topKillRisk": "EN ÖLDÜRÜCÜ RİSK",
  "workspace.section.buildFirst": "İLK BUNU KUR",

  "workspace.loop.trigger": "TETİKLEYİCİ",
  "workspace.loop.action": "AKSİYON",
  "workspace.loop.reward": "ÖDÜL",
  "workspace.loop.reinvestment": "YENİDEN YATIRIM",
  "workspace.loop.kFactor": "Beklenen K-faktör: {value}",
  "workspace.severity.p": "O",   // Olasılık
  "workspace.severity.i": "E",   // Etki

  // Signal breakdown key humanization (AI returns snake_case English keys)
  "signal.problem_intensity": "Sorun Yoğunluğu",
  "signal.willingness_to_pay": "Ödeme İsteği",
  "signal.frequency_of_use": "Kullanım Sıklığı",
  "signal.distribution_advantage": "Dağıtım Avantajı",
  "signal.switching_cost_creation": "Geçiş Maliyeti Yaratımı",
};

const en: Dict = {
  "brand.eyebrow": "COFOUNDER OS",
  "nav.ventures": "Ventures",
  "nav.journal": "Journal",
  "nav.insights": "Insights",
  "nav.settings": "Settings",

  "common.cancel": "Cancel",
  "common.name": "NAME",
  "common.idea": "IDEA",
  "common.stage": "STAGE",
  "common.retry": "Retry",
  "common.close": "Close",

  "errors.bothRequired": "Both fields are required.",
  "errors.createFailed": "Failed to create.",
  "errors.logFailed": "Failed to log.",
  "errors.generic": "Something went wrong.",
  "errors.generateFailed": "Generation failed.",

  "stages.ideation": "Ideation",
  "stages.prototype": "Prototype",
  "stages.beta": "Beta",
  "stages.launched": "Launched",

  "ventures.title": "Ventures",
  "ventures.activeCount": "{count} active",
  "ventures.emptyTitle": "Initialize your first venture",
  "ventures.emptyBody":
    "Drop in an idea. The AI co-founder returns a phased execution plan, PMF score, moat matrix, growth loops, and a pre-mortem.",
  "ventures.startVenture": "Start Venture",
  "ventures.new": "New Venture",
  "ventures.newSubtitle":
    "Give it a name and the raw idea in one sentence. The AI will draft the rest.",
  "ventures.namePlaceholder": "e.g. Cofounder OS",
  "ventures.ideaPlaceholder": "A mobile OS that acts as an AI technical co-founder…",
  "ventures.create": "Create Venture",
  "ventures.updated": "Updated {time}",

  "time.secAgo": "{n}s ago",
  "time.minAgo": "{n}m ago",
  "time.hourAgo": "{n}h ago",
  "time.dayAgo": "{n}d ago",

  "journal.eyebrow": "DECISIONS",
  "journal.title": "Journal",
  "journal.log": "Log",
  "journal.filter.all": "All",
  "journal.filter.type1": "Type 1 · Irreversible",
  "journal.filter.type2": "Type 2 · Reversible",
  "journal.type1Badge": "TYPE 1 · IRREVERSIBLE",
  "journal.type2Badge": "TYPE 2 · REVERSIBLE",
  "journal.critiqueLabel": "CO-FOUNDER CRITIQUE",
  "journal.emptyTitle": "No decisions yet",
  "journal.emptyBody":
    "Log your first Type 1 or Type 2 decision. The AI will critique your blind spots.",
  "journal.sheetTitle": "Log a Decision",
  "journal.sheetSubtitle": "Classify by reversibility. Type 2 decisions should be made fast.",
  "journal.decisionField": "DECISION",
  "journal.decisionPlaceholder": "e.g. Move billing from Stripe to Paddle",
  "journal.contextField": "CONTEXT",
  "journal.contextPlaceholder": "Why now? What are the tradeoffs?",
  "journal.typeField": "TYPE",
  "journal.type1Short": "Type 1",
  "journal.type2Short": "Type 2",
  "journal.type1Sub": "Irreversible",
  "journal.type2Sub": "Reversible",
  "journal.submit": "Log & Critique",

  "insights.eyebrow": "OBSERVABILITY",
  "insights.title": "Insights",
  "insights.pmfLabel": "AVERAGE PMF SCORE",
  "insights.of100": "/ 100",
  "insights.pmfHint":
    "Superhuman 40% threshold marked. Above it → category-defining trajectory.",
  "insights.note":
    "High Type 2 velocity + rising average PMF is the healthiest founder signal. Type 1 count should stay low.",
  "kpi.ventures": "VENTURES",
  "kpi.artifacts": "ARTIFACTS",
  "kpi.decisions": "DECISIONS",
  "kpi.type1": "TYPE 1",
  "kpi.type2": "TYPE 2",
  "kpi.velocity": "VELOCITY",

  "settings.title": "Settings",
  "settings.section.core": "CORE",
  "settings.section.constitution": "CONSTITUTION",
  "settings.section.roadmap": "ROADMAP",
  "settings.section.language": "LANGUAGE",
  "settings.row.aiModel": "AI Model",
  "settings.row.runtime": "Runtime",
  "settings.row.version": "Version",
  "settings.row.language": "Interface Language",
  "settings.row.languageValue": "English",
  "settings.row.languageHint": "Multi-language coming soon",
  "settings.constitution":
    "Cofounder OS operates under the Version 11 Constitution: default-alive unit economics, 10x defensibility moats, first-principles reasoning, Stripe/Linear/Apple craftsmanship. AI outputs are held to these standards.",
  "settings.roadmap.p1": "Phase 1",
  "settings.roadmap.p1Title": "Cognitive Core MVP",
  "settings.roadmap.p2": "Phase 2",
  "settings.roadmap.p2Title": "Strategy Engines · Pre-mortems + Growth Loops",
  "settings.roadmap.p3": "Phase 3",
  "settings.roadmap.p3Title": "Governance · Auth + Cloud Sync + Sharing",
  "settings.roadmap.p4": "Phase 4",
  "settings.roadmap.p4Title": "Autonomous Ops · Streaming + A/B + Telemetry",
  "settings.shipping": "SHIPPING",
  "settings.aiModelValue": "Claude Sonnet 4.5",
  "settings.runtimeValue": "FastAPI + MongoDB",
  "settings.versionValue": "1.0.0 · Phase 1",

  "workspace.eyebrow": "VENTURE",
  "workspace.ideaLabel": "THE IDEA",
  "workspace.tab.plan": "Plan",
  "workspace.tab.pmf": "PMF",
  "workspace.tab.moat": "Moats",
  "workspace.tab.premortem": "Pre-mortem",
  "workspace.tab.growth": "Growth",
  "workspace.generate": "Generate",
  "workspace.regenerate": "Regenerate",
  "workspace.reasoning": "Reasoning…",

  "workspace.empty.plan.title": "Generate an execution plan",
  "workspace.empty.plan.body":
    "A 4–5 phase roadmap with tasks, success metrics, and kill criteria.",
  "workspace.empty.pmf.title": "Score product-market fit",
  "workspace.empty.pmf.body":
    "Superhuman 40% framework with signal breakdown and next experiments.",
  "workspace.empty.moat.title": "Design the 10x moat matrix",
  "workspace.empty.moat.body":
    "Rank network effects, data flywheels, switching costs, and cost scaling.",
  "workspace.empty.premortem.title": "Run a pre-mortem",
  "workspace.empty.premortem.body":
    "Assume the venture failed. Identify top failure modes and mitigations.",
  "workspace.empty.growth.title": "Design growth loops",
  "workspace.empty.growth.body":
    "Self-sustaining viral, content, or retention loops with expected k-factor.",

  "workspace.section.northStar": "NORTH STAR",
  "workspace.section.killCriteria": "KILL CRITERIA",
  "workspace.section.pmfLabel": "PMF SCORE",
  "workspace.section.signalBreakdown": "SIGNAL BREAKDOWN",
  "workspace.section.topRisks": "TOP RISKS",
  "workspace.section.nextExperiments": "NEXT EXPERIMENTS",
  "workspace.section.verdict": "VERDICT",
  "workspace.section.prioritize": "PRIORITIZE",
  "workspace.section.topKillRisk": "TOP KILL RISK",
  "workspace.section.buildFirst": "BUILD FIRST",

  "workspace.loop.trigger": "TRIGGER",
  "workspace.loop.action": "ACTION",
  "workspace.loop.reward": "REWARD",
  "workspace.loop.reinvestment": "REINVESTMENT",
  "workspace.loop.kFactor": "Expected K-factor: {value}",
  "workspace.severity.p": "P",
  "workspace.severity.i": "I",

  "signal.problem_intensity": "Problem Intensity",
  "signal.willingness_to_pay": "Willingness to Pay",
  "signal.frequency_of_use": "Frequency of Use",
  "signal.distribution_advantage": "Distribution Advantage",
  "signal.switching_cost_creation": "Switching Cost Creation",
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

/** Reactive hook — subscribes the component to locale changes. */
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

/** Uppercase using the active locale (fixes Turkish i → İ correctly). */
export function tUpper(key: string, params?: Record<string, string | number>): string {
  const s = t(key, params);
  return s.toLocaleUpperCase(currentLocale === "tr" ? "tr-TR" : "en-US");
}

/** Locale-safe uppercase for arbitrary already-resolved strings. */
export function upper(s: string): string {
  return s.toLocaleUpperCase(currentLocale === "tr" ? "tr-TR" : "en-US");
}

/** Human-readable signal label lookup with graceful fallback. */
export function tSignal(key: string): string {
  const localized = dicts[currentLocale][`signal.${key}`];
  if (localized) return localized;
  return key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Turkish / English relative time formatter, dispatches to t(). */
export function relativeTime(iso: string): string {
  const now = Date.now();
  const at = new Date(iso).getTime();
  const diff = Math.max(1, Math.floor((now - at) / 1000));
  if (diff < 60) return t("time.secAgo", { n: diff });
  if (diff < 3600) return t("time.minAgo", { n: Math.floor(diff / 60) });
  if (diff < 86400) return t("time.hourAgo", { n: Math.floor(diff / 3600) });
  return t("time.dayAgo", { n: Math.floor(diff / 86400) });
}
