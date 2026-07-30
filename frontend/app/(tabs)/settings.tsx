import { View, Text, StyleSheet, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import { theme } from "@/src/theme";

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>COFOUNDER OS</Text>
        <Text style={styles.title}>Settings</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: theme.space.lg, paddingBottom: 140 }}>
        <Section title="Core">
          <Row icon="hardware-chip-outline" label="AI Model" value="Claude Sonnet 4.5" />
          <Row icon="server-outline" label="Runtime" value="FastAPI + MongoDB" />
          <Row icon="pulse-outline" label="Version" value="1.0.0 · Phase 1" />
        </Section>

        <Section title="Constitution">
          <Text style={styles.body}>
            Cofounder OS operates under the Version 11 Constitution: Default-Alive
            unit economics, 10x defensibility moats, first-principles reasoning,
            Stripe/Linear/Apple craftsmanship. AI outputs are held to these
            standards.
          </Text>
        </Section>

        <Section title="Roadmap">
          <RoadmapRow phase="Phase 1" title="Cognitive Core MVP" state="active" />
          <RoadmapRow phase="Phase 2" title="Strategy Engines · Pre-mortems + Growth Loops" state="next" />
          <RoadmapRow phase="Phase 3" title="Governance · Auth + Cloud Sync + Sharing" state="future" />
          <RoadmapRow phase="Phase 4" title="Autonomous Ops · Streaming + A/B + Telemetry" state="future" />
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
          <Text style={styles.activeBadgeText}>SHIPPING</Text>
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
  eyebrow: {
    color: theme.color.brand, letterSpacing: 2, fontSize: 10, fontWeight: "700",
  },
  title: {
    color: theme.color.text, fontSize: theme.type.xxxl, fontWeight: "700", letterSpacing: -0.5,
    marginTop: 2,
  },
  sectionTitle: {
    color: theme.color.textDim, fontSize: 11, fontWeight: "700", letterSpacing: 1.5,
    textTransform: "uppercase", marginBottom: theme.space.sm, marginLeft: 4,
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
});
