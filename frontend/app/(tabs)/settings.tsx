import { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  Switch,
  ActivityIndicator,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import { theme } from "@/src/theme";
import { api, type MemoryEntry } from "@/src/api";
import { t, useLocale, type Locale } from "@/src/i18n";

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const [locale, setLocale] = useLocale();

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>{t("brand.eyebrow")}</Text>
        <Text style={styles.title}>{t("settings.title")}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: theme.space.lg, paddingBottom: 140 }}>
        <Section title={t("settings.section.model")}>
          <Row icon="hardware-chip-outline" label={t("settings.row.model")} value={t("settings.aiModelValue")} />
          <Row icon="business-outline" label={t("settings.row.provider")} value={t("settings.providerValue")} />
          <Row icon="server-outline" label={t("settings.row.runtime")} value={t("settings.runtimeValue")} />
          <Row icon="pulse-outline" label={t("settings.row.version")} value={t("settings.versionValue")} />
        </Section>

        <Section title={t("settings.section.language")}>
          <View style={styles.row}>
            <View style={styles.rowLeft}>
              <Ionicons name="language-outline" size={16} color={theme.color.textDim} />
              <Text style={styles.rowLabel}>{t("settings.row.language")}</Text>
            </View>
            <View style={styles.pillRow}>
              {(["tr", "en"] as Locale[]).map((l) => {
                const active = locale === l;
                return (
                  <Pressable
                    key={l}
                    testID={`language-${l}`}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setLocale(l);
                    }}
                    style={[styles.langPill, active && styles.langPillActive]}
                  >
                    <Text style={[styles.langPillText, active && styles.langPillTextActive]}>
                      {l === "tr" ? "TR" : "EN"}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={styles.hintRow}>
            <Ionicons name="information-circle-outline" size={14} color={theme.color.textFaint} />
            <Text style={styles.hintText}>{t("settings.row.languageHint")}</Text>
          </View>
        </Section>

        <MemorySection />

        <Section title={t("settings.section.about")}>
          <Text style={styles.body}>{t("settings.about.body")}</Text>
        </Section>

        <Section title={t("settings.section.roadmap")}>
          <RoadmapRow phase={t("settings.roadmap.p1")} title={t("settings.roadmap.p1Title")} state="active" />
          <RoadmapRow phase={t("settings.roadmap.p2")} title={t("settings.roadmap.p2Title")} state="next" />
          <RoadmapRow phase={t("settings.roadmap.p3")} title={t("settings.roadmap.p3Title")} state="future" />
          <RoadmapRow phase={t("settings.roadmap.p4")} title={t("settings.roadmap.p4Title")} state="future" />
        </Section>
      </ScrollView>
    </View>
  );
}

function MemorySection() {
  const [memories, setMemories] = useState<MemoryEntry[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.listMemory().then(setMemories).catch(() => {});
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const add = async () => {
    const content = draft.trim();
    if (!content || busy) return;
    setBusy(true);
    try {
      await api.addMemory(content);
      setDraft("");
      load();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e) {
      console.warn(e);
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (m: MemoryEntry) => {
    try {
      await api.updateMemory(m.id, { enabled: !m.enabled });
      load();
    } catch (e) {
      console.warn(e);
    }
  };

  const remove = async (m: MemoryEntry) => {
    try {
      await api.deleteMemory(m.id);
      load();
    } catch (e) {
      console.warn(e);
    }
  };

  return (
    <Section title={t("settings.section.memory")}>
      <View style={styles.hintRow}>
        <Ionicons name="bulb-outline" size={14} color={theme.color.textFaint} />
        <Text style={styles.hintText}>{t("settings.memory.hint")}</Text>
      </View>
      <View style={styles.memoryInputRow}>
        <TextInput
          testID="memory-input"
          value={draft}
          onChangeText={setDraft}
          placeholder={t("settings.memory.placeholder")}
          placeholderTextColor={theme.color.textFaint}
          style={styles.memoryInput}
          maxLength={500}
        />
        <Pressable
          testID="memory-add"
          onPress={add}
          disabled={busy || !draft.trim()}
          style={[styles.memoryAddBtn, (busy || !draft.trim()) && { opacity: 0.4 }]}
        >
          {busy ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.memoryAddText}>{t("settings.memory.add")}</Text>
          )}
        </Pressable>
      </View>
      {memories.length === 0 ? (
        <Text style={styles.memoryEmpty}>{t("settings.memory.empty")}</Text>
      ) : (
        memories.map((m) => (
          <View key={m.id} style={styles.row}>
            <View style={styles.rowLeft}>
              <Switch
                testID={`memory-toggle-${m.id}`}
                value={m.enabled}
                onValueChange={() => toggle(m)}
                trackColor={{ true: theme.color.brand, false: theme.color.surface4 }}
                thumbColor="#fff"
              />
              <Text
                style={[styles.memoryText, !m.enabled && { color: theme.color.textFaint }]}
                numberOfLines={2}
              >
                {m.content}
              </Text>
            </View>
            <Pressable testID={`memory-delete-${m.id}`} onPress={() => remove(m)} hitSlop={10}>
              <Ionicons name="trash-outline" size={18} color={theme.color.textFaint} />
            </Pressable>
          </View>
        ))
      )}
    </Section>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: theme.space.xl }}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionCard}>{children}</View>
    </View>
  );
}

function Row({ icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <View style={styles.row}>
      <View style={styles.rowLeft}>
        <Ionicons name={icon} size={16} color={theme.color.textDim} />
        <Text style={styles.rowLabel}>{label}</Text>
      </View>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

function RoadmapRow({ phase, title, state }: { phase: string; title: string; state: "active" | "next" | "future" }) {
  const dotColor =
    state === "active" ? theme.color.brand :
    state === "next" ? theme.color.warning :
    theme.color.surface4;
  return (
    <View style={styles.row}>
      <View style={styles.rowLeft}>
        <View style={[styles.roadmapDot, { backgroundColor: dotColor }]} />
        <View>
          <Text style={styles.rowLabel}>{phase}</Text>
          <Text style={styles.roadmapTitle}>{title}</Text>
        </View>
      </View>
      {state === "active" && (
        <View style={styles.activeBadge}>
          <Text style={styles.activeBadgeText}>{t("settings.shipping")}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.color.surface },
  header: {
    paddingHorizontal: theme.space.lg,
    paddingTop: theme.space.md,
    paddingBottom: theme.space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.color.divider,
  },
  eyebrow: { color: theme.color.brand, letterSpacing: 2, fontSize: 10, fontWeight: "700" },
  title: {
    color: theme.color.text, fontSize: theme.type.xxxl, fontWeight: "700",
    letterSpacing: -0.5, marginTop: 2,
  },
  sectionTitle: {
    color: theme.color.textDim, fontSize: 11, fontWeight: "700", letterSpacing: 1.5,
    marginBottom: theme.space.sm, marginLeft: 4,
  },
  sectionCard: {
    backgroundColor: theme.color.surface2,
    borderRadius: theme.radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
    overflow: "hidden",
  },
  row: {
    paddingHorizontal: theme.space.md,
    paddingVertical: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.color.divider,
  },
  rowLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  rowLabel: { color: theme.color.text, fontSize: theme.type.base, fontWeight: "600" },
  rowValue: { color: theme.color.textDim, fontSize: theme.type.base },
  body: {
    padding: theme.space.md,
    color: theme.color.textDim,
    fontSize: theme.type.base,
    lineHeight: 22,
  },
  roadmapDot: { width: 10, height: 10, borderRadius: 5 },
  roadmapTitle: { color: theme.color.textDim, fontSize: theme.type.sm, marginTop: 2 },
  activeBadge: {
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: theme.radius.pill,
    backgroundColor: theme.color.brandSoft,
  },
  activeBadgeText: {
    color: theme.color.brandGlow, fontSize: 9, fontWeight: "700", letterSpacing: 1,
  },
  pillRow: { flexDirection: "row", gap: 6 },
  langPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  langPillActive: {
    backgroundColor: theme.color.brandSoft,
    borderColor: theme.color.brand,
  },
  langPillText: {
    color: theme.color.textDim, fontSize: 11, fontWeight: "700", letterSpacing: 1,
  },
  langPillTextActive: { color: theme.color.brandGlow },
  hintRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: theme.space.md,
    paddingVertical: 10,
  },
  hintText: { color: theme.color.textFaint, fontSize: theme.type.sm, flex: 1 },

  memoryInputRow: {
    flexDirection: "row",
    gap: theme.space.sm,
    paddingHorizontal: theme.space.md,
    paddingBottom: theme.space.md,
    alignItems: "center",
  },
  memoryInput: {
    flex: 1,
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.md,
    paddingVertical: 10,
    color: theme.color.text,
    fontSize: theme.type.base,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  memoryAddBtn: {
    backgroundColor: theme.color.brand,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.md,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 60,
  },
  memoryAddText: { color: "#fff", fontWeight: "700", fontSize: theme.type.sm },
  memoryEmpty: {
    color: theme.color.textFaint,
    fontSize: theme.type.sm,
    paddingHorizontal: theme.space.md,
    paddingBottom: theme.space.md,
  },
  memoryText: { color: theme.color.text, fontSize: theme.type.sm, flex: 1, lineHeight: 18 },
});
