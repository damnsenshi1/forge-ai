/**
 * Uygulama içi güncelleme. Testlerden geçen her sürümün bilgisi GitHub'daki sabit "guncel" yayınına yazılır;
 * uygulama onu okur, APK'yı indirir ve Android'in kendi kurulum ekranını açar. Son onay hep kullanıcıdadır.
 * Android yalnız aynı imzayı taşıyan APK'yı eskisinin üstüne kurar.
 * Play Store sürümünde bu dosya ve REQUEST_INSTALL_PACKAGES izni çıkarılmalıdır.
 */
import { useEffect, useSyncExternalStore } from "react";
import { AppState, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Constants from "expo-constants";
import * as Files from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";

import { t } from "@/src/i18n";
import { theme } from "@/src/theme";

const RELEASES = "https://github.com/damnsenshi1/forge-ai/releases/download/";
const SOURCE = process.env.EXPO_PUBLIC_UPDATE_URL || `${RELEASES}guncel/surum.json`;
const APK = `${Files.cacheDirectory}forge-guncelleme.apk`;
const EVERY = 30 * 60_000;

type Info = { version: string; code: number; url: string; notes: string };
type State = { info: Info | null; phase: "idle" | "loading" | "failed"; percent: number };

let state: State = { info: null, phase: "idle", percent: 0 };
let checked = 0;
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

const current = Constants.expoConfig?.android?.versionCode ?? 0;

async function check(): Promise<void> {
  if (Platform.OS !== "android" || state.phase === "loading" || Date.now() - checked < EVERY) return;
  checked = Date.now();
  try {
    const r = await fetch(`${SOURCE}?t=${checked}`, { headers: { "Cache-Control": "no-cache" } });
    if (!r.ok) return;
    const x = await r.json();
    const good = Number.isInteger(x?.code) && typeof x.version === "string" && typeof x.url === "string" && x.url.startsWith(RELEASES);
    if (good && x.code > current) set({ info: { version: x.version, code: x.code, url: x.url, notes: String(x.notes ?? "") } });
  } catch {
    checked = 0; // internet yoksa sonra yeniden bakılır
  }
}

async function install(): Promise<void> {
  if (!state.info || state.phase === "loading") return;
  set({ phase: "loading", percent: 0 });
  try {
    const job = Files.createDownloadResumable(state.info.url, APK, {}, (p) => {
      const percent = p.totalBytesExpectedToWrite > 0 ? Math.floor((p.totalBytesWritten / p.totalBytesExpectedToWrite) * 100) : 0;
      if (percent !== state.percent) set({ percent });
    });
    const done = await job.downloadAsync();
    if (done?.status !== 200) throw new Error(`indirme ${done?.status}`);
    set({ phase: "idle" });
    await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
      data: await Files.getContentUriAsync(done.uri), type: "application/vnd.android.package-archive", flags: 1,
    });
  } catch (e) {
    console.warn("güncelleme kurulamadı", e);
    set({ phase: "failed" });
  }
}

export function useUpdate(): State {
  useEffect(() => {
    void check();
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") void check(); });
    return () => sub.remove();
  }, []);
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state, () => state);
}

/** Yeni sürüm varsa görünür. */
export function UpdateCard() {
  const { info, phase, percent } = useUpdate();
  if (!info) return null;
  const loading = phase === "loading";
  return (
    <View style={s.card} testID="update-card">
      <View style={{ flex: 1 }}>
        <Text style={s.title}>{t("update.title", { version: info.version })}</Text>
        <Text style={[s.note, phase === "failed" && { color: theme.color.error }]}>
          {phase === "failed" ? t("update.failed") : loading ? t("update.loading", { n: percent }) : info.notes.trim() || t("update.ready")}
        </Text>
        {loading && <View style={s.track}><View style={[s.fill, { width: `${percent}%` }]} /></View>}
      </View>
      {!loading && (
        <Pressable testID="update-now" accessibilityRole="button" onPress={install} style={({ pressed }) => [s.button, pressed && { opacity: 0.8 }]}>
          <Text style={s.buttonText}>{t(phase === "failed" ? "common.retry" : "update.now")}</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: theme.color.brandSoft, borderRadius: theme.radius.lg, padding: 16, marginBottom: 18 },
  title: { color: theme.color.text, fontFamily: theme.font.strong, fontSize: 16 },
  note: { color: theme.color.textDim, fontFamily: theme.font.body, fontSize: 14, lineHeight: 20, marginTop: 3 },
  track: { height: 5, borderRadius: 3, backgroundColor: theme.color.surface4, overflow: "hidden", marginTop: 10 },
  fill: { height: 5, borderRadius: 3, backgroundColor: theme.color.brand },
  button: { height: 44, paddingHorizontal: 16, borderRadius: 13, backgroundColor: theme.color.brand, justifyContent: "center" },
  buttonText: { color: theme.color.onBrand, fontFamily: theme.font.strong, fontSize: 15 },
});
