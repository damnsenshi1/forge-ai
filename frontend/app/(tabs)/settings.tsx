import { useCallback, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import Constants from "expo-constants";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, type Me, type MemoryEntry, type ModelInfo } from "@/src/api";
import { t, useLocale, type Locale } from "@/src/i18n";
import { push } from "@/src/notify";
import { getModel, saveModel } from "@/src/prefs";
import { session } from "@/src/session";
import { theme } from "@/src/theme";
import { UpdateCard } from "@/src/update";
import { EmberButton, ErrorBox, IconButton, Sheet, SheetRow, type IconName } from "@/src/ui";

const LANGS: Record<Locale, string> = { tr: "Türkçe", en: "English" };

/** Bilinen modellerin kısa açıklaması; bilinmeyende ücret durumu yazar. */
export function modelNote(m: ModelInfo): string {
  const note = t(`model.${m.key}`);
  return note.startsWith("model.") ? t(m.free ? "settings.free" : "settings.paid") : note;
}

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const [locale, setLocale] = useLocale();
  const [me, setMe] = useState<Me | null>(null);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [model, setModel] = useState<string | null>(null);
  const [memory, setMemory] = useState<MemoryEntry[]>([]);
  const [pushOn, setPushOn] = useState(false);
  const [pushNote, setPushNote] = useState<string | null>(null);
  const [open, setOpen] = useState<"memory" | "language" | "push" | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [m, list, notes, saved] = await Promise.all([api.me(), api.listModels(), api.listMemory(), getModel()]);
      setMe(m);
      setPushOn(await push.isOn());
      setModels(list.models);
      setMemory(notes);
      setModel(list.models.some((x) => x.key === saved) ? saved : list.default);
      setErr(null);
    } catch (e: any) {
      setErr(e?.message ?? t("errors.loadFailed"));
    }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const logout = async () => {
    await push.forget();
    await api.logout().catch(() => {});
    await session.clear();
  };

  const togglePush = async () => {
    setPushNote(null);
    try {
      if (pushOn) await push.turnOff();
      else await push.turnOn();
      setPushOn(!pushOn);
    } catch (e: any) {
      setPushNote(e?.message ?? t("errors.generic"));
    }
  };
  const testPush = async () => {
    setPushNote(null);
    try {
      await push.turnOn();
      await api.testPush();
      setPushNote(t("push.sent"));
    } catch (e: any) {
      setPushNote(e?.message ?? t("errors.generic"));
    }
  };

  const name = me?.email.split("@")[0] ?? "";
  const used = me ? Math.min(1, me.used_today / Math.max(1, me.daily_limit)) : 0;

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: theme.space.page, paddingTop: 14, paddingBottom: 28 }}>
        <Text style={s.title}>{t("settings.title")}</Text>
        {err && <ErrorBox text={err} onRetry={load} testID="settings-error" style={{ marginBottom: 14 }} />}

        <UpdateCard />

        <View style={[s.card, { padding: 16 }]}>
          <View style={s.who}>
            <View style={s.avatar}><Text style={s.letter}>{name.charAt(0).toLocaleUpperCase(locale) || "·"}</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={s.name} numberOfLines={1}>{me?.email ?? "…"}</Text>
              <Text style={s.note}>{t("settings.account")}</Text>
            </View>
          </View>
          <View style={s.usage}>
            <Text style={s.label}>{t("settings.row.usage")}</Text>
            <Text style={s.value}>{me ? `${me.used_today} / ${me.daily_limit}` : "…"}</Text>
          </View>
          <View style={s.track}>
            <LinearGradient colors={theme.ember} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[s.fill, { width: `${used * 100}%`, minWidth: used ? 8 : 0 }]} />
          </View>
        </View>

        <Text style={s.section}>{t("settings.model")}</Text>
        <View style={s.card}>
          {models.map((m, i) => (
            <Pressable
              key={m.key} testID={`default-${m.key}`} accessibilityRole="radio" accessibilityState={{ checked: model === m.key }}
              onPress={() => { setModel(m.key); void saveModel(m.key); Haptics.selectionAsync().catch(() => {}); }}
              style={({ pressed }) => [s.row, { minHeight: 66 }, i > 0 && s.line, pressed && { backgroundColor: theme.color.surface3 }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={s.label}>{m.label}</Text>
                <Text style={s.note}>{modelNote(m)}</Text>
              </View>
              <Ionicons name={model === m.key ? "checkmark-circle" : "ellipse-outline"} size={25} color={model === m.key ? theme.color.brand : theme.color.borderStrong} />
            </Pressable>
          ))}
        </View>

        <Text style={s.section}>{t("settings.app")}</Text>
        <View style={s.card}>
          <Row first icon="bookmark-outline" label={t("settings.memory")} value={memory.length ? t("settings.memory.count", { n: memory.length }) : ""} onPress={() => setOpen("memory")} testID="open-memory" />
          {push.supported && <Row icon="notifications-outline" label={t("push.row")} onPress={() => { setPushNote(null); setOpen("push"); }} testID="open-push" />}
          <Row icon="language-outline" label={t("settings.row.language")} value={LANGS[locale]} onPress={() => setOpen("language")} testID="open-language" />
          <Row icon="information-circle-outline" label={t("settings.row.version")} value={Constants.expoConfig?.version ?? ""} />
          <Row icon="log-out-outline" label={t("settings.logout")} danger onPress={logout} testID="logout" />
        </View>
      </ScrollView>

      <Sheet open={open === "language"} onClose={() => setOpen(null)} title={t("settings.row.language")}>
        {(Object.keys(LANGS) as Locale[]).map((l) => (
          <SheetRow key={l} testID={`language-${l}`} label={LANGS[l]} selected={l === locale} onPress={() => { setLocale(l); setOpen(null); }} />
        ))}
      </Sheet>
      <Sheet open={open === "push"} onClose={() => setOpen(null)} title={t("push.row")}>
        <View style={[s.memory, { paddingHorizontal: 12 }]}>
          <Text style={s.memoryText}>{t("push.hint")}</Text>
          <Switch
            testID="push-toggle" value={pushOn} onValueChange={togglePush} accessibilityLabel={t("push.row")} thumbColor="#fff"
            trackColor={{ true: theme.color.brand, false: theme.color.surface4 }}
          />
        </View>
        <SheetRow testID="push-test" icon="paper-plane-outline" label={t("push.test")} disabled={!pushOn} onPress={testPush} />
        {pushNote && <Text style={[s.note, { padding: 12, lineHeight: 20 }]} testID="push-note">{pushNote}</Text>}
      </Sheet>
      <Sheet open={open === "memory"} onClose={() => setOpen(null)} title={t("settings.memory")}>
        <Memory items={memory} reload={async () => setMemory(await api.listMemory())} auto={me?.auto_memory ?? true} onAuto={(on) => setMe((m) => (m ? { ...m, auto_memory: on } : m))} />
      </Sheet>
    </View>
  );
}

function Row({
  icon, label, value, onPress, testID, danger, first,
}: { icon: IconName; label: string; value?: string; onPress?: () => void; testID?: string; danger?: boolean; first?: boolean }) {
  const inner = (
    <>
      <Ionicons name={icon} size={22} color={danger ? theme.color.error : theme.color.textDim} />
      <Text style={[s.label, { flex: 1 }, danger && { color: theme.color.error }]}>{label}</Text>
      {!!value && <Text style={s.value}>{value}</Text>}
      {onPress && !danger && <Ionicons name="chevron-forward" size={18} color={theme.color.textFaint} />}
    </>
  );
  if (!onPress) return <View style={[s.row, !first && s.line]}>{inner}</View>;
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.row, !first && s.line, pressed && { backgroundColor: theme.color.surface3 }]}>
      {inner}
    </Pressable>
  );
}

function Memory({
  items, reload, auto, onAuto,
}: { items: MemoryEntry[]; reload: () => Promise<void>; auto: boolean; onAuto: (on: boolean) => void }) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setErr(null);
    try {
      await work();
      await reload();
    } catch (e: any) {
      setErr(e?.message ?? t("errors.generic"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ paddingHorizontal: 12, gap: 12 }}>
      <Text style={[s.note, { lineHeight: 20 }]}>{t("settings.memory.hint")}</Text>
      <View style={s.memory}>
        <View style={{ flex: 1 }}>
          <Text style={s.label}>{t("memory.auto")}</Text>
          <Text style={[s.note, { lineHeight: 19 }]}>{t("memory.autoHint")}</Text>
        </View>
        <Switch
          testID="memory-auto" value={auto} accessibilityLabel={t("memory.auto")} thumbColor="#fff"
          trackColor={{ true: theme.color.brand, false: theme.color.surface4 }}
          onValueChange={(on) => run(async () => { await api.setAutoMemory(on); onAuto(on); })}
        />
      </View>
      <View style={s.memoryAdd}>
        <TextInput
          testID="memory-input" value={draft} onChangeText={setDraft} maxLength={500} placeholder={t("settings.memory.placeholder")}
          placeholderTextColor={theme.color.textFaint} style={[s.memoryInput, Platform.OS === "web" && ({ outlineStyle: "none" } as any)]}
        />
        <EmberButton
          testID="memory-add" label={t("settings.memory.add")} disabled={!draft.trim()} busy={busy} style={{ height: 50 }}
          onPress={() => run(async () => { await api.addMemory(draft.trim()); setDraft(""); })}
        />
      </View>
      {err && <ErrorBox text={err} />}
      {items.length === 0 ? (
        <Text style={[s.note, { paddingBottom: 8 }]}>{t("settings.memory.empty")}</Text>
      ) : (
        <View>
          {items.map((m) => (
            <View key={m.id} style={s.memory}>
              <Switch
                testID={`memory-toggle-${m.id}`} value={m.enabled} accessibilityLabel={m.content} thumbColor="#fff"
                trackColor={{ true: theme.color.brand, false: theme.color.surface4 }} onValueChange={() => run(() => api.updateMemory(m.id, { enabled: !m.enabled }))}
              />
              <Text style={[s.memoryText, !m.enabled && { color: theme.color.textFaint }]}>{m.content}</Text>
              <IconButton icon="trash-outline" label={t("common.delete")} testID={`memory-delete-${m.id}`} onPress={() => run(() => api.deleteMemory(m.id))} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.color.surface },
  title: { color: theme.color.text, fontFamily: theme.font.title, fontSize: 32, letterSpacing: -0.4, marginBottom: 18 },
  section: { color: theme.color.text, fontFamily: theme.font.title, fontSize: 18, marginTop: 28, marginBottom: 10 },
  card: { backgroundColor: theme.color.surface2, borderRadius: theme.radius.lg, overflow: "hidden" },
  who: { flexDirection: "row", alignItems: "center", gap: 14 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: theme.color.brandSoft, alignItems: "center", justifyContent: "center" },
  letter: { color: theme.color.brand, fontFamily: theme.font.title, fontSize: 21 },
  name: { color: theme.color.text, fontFamily: theme.font.strong, fontSize: 16 },
  usage: { flexDirection: "row", justifyContent: "space-between", marginTop: 20, marginBottom: 9 },
  track: { height: 6, borderRadius: 3, backgroundColor: theme.color.surface4, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 58, paddingHorizontal: 16, paddingVertical: 8 },
  line: { borderTopWidth: 1, borderTopColor: theme.color.border },
  label: { color: theme.color.text, fontFamily: theme.font.medium, fontSize: 16 },
  value: { color: theme.color.textDim, fontFamily: theme.font.body, fontSize: 15 },
  note: { color: theme.color.textDim, fontFamily: theme.font.body, fontSize: 14, marginTop: 1 },
  memoryAdd: { flexDirection: "row", gap: 8 },
  memoryInput: { flex: 1, height: 50, borderRadius: theme.radius.md, backgroundColor: theme.color.surface3, paddingHorizontal: 14, color: theme.color.text, fontFamily: theme.font.body, fontSize: 16 },
  memory: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
  memoryText: { flex: 1, color: theme.color.text, fontFamily: theme.font.body, fontSize: 15, lineHeight: 21 },
});
