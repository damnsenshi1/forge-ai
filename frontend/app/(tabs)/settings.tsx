import { View, Text, StyleSheet, ScrollView, Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import { theme } from "@/src/theme";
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
        <Section title={t("settings.section.core")}>
          <Row icon="hardware-chip-outline" label={t("settings.row.aiModel")} value={t("settings.aiModelValue")} />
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
                    <Text
                      style={[
                        styles.langPillText,
                        active && styles.langPillTextActive,
                      ]}
                    >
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

        <Section title={t("settings.section.constitution")}>
          <Text style={styles.body}>{t("settings.constitution")}</Text>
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
    color: theme.color.textDim,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1,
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
});
