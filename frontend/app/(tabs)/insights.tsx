import { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, RefreshControl } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { theme } from "@/src/theme";
import { api, type Insights } from "@/src/api";

export default function InsightsScreen() {
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<Insights | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.insights());
    } catch (e) {
      console.warn("insights", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>OBSERVABILITY</Text>
        <Text style={styles.title}>Insights</Text>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={theme.color.brand} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: theme.space.lg, paddingBottom: 140 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { setRefreshing(true); load(); }}
              tintColor={theme.color.brand}
            />
          }
        >
          {/* Hero PMF */}
          <View style={styles.hero} testID="insights-hero-pmf">
            <Text style={styles.heroLabel}>AVERAGE PMF SCORE</Text>
            <View style={styles.heroValueRow}>
              <Text style={styles.heroValue}>{data?.avg_pmf_score ?? 0}</Text>
              <Text style={styles.heroUnit}>/ 100</Text>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${Math.min(100, Math.max(0, data?.avg_pmf_score ?? 0))}%` },
                ]}
              />
              <View style={[styles.progressMarker, { left: "40%" }]} />
            </View>
            <Text style={styles.heroHint}>
              Superhuman 40% threshold marked. Above it → category-defining trajectory.
            </Text>
          </View>

          {/* KPI grid */}
          <View style={styles.grid}>
            <Kpi icon="rocket-outline" label="Ventures" value={data?.projects ?? 0} />
            <Kpi icon="cube-outline" label="Artifacts" value={data?.artifacts ?? 0} />
            <Kpi icon="book-outline" label="Decisions" value={data?.decisions ?? 0} />
            <Kpi
              icon="lock-closed-outline"
              label="Type 1"
              value={data?.type1_decisions ?? 0}
              accent={theme.color.error}
            />
            <Kpi
              icon="swap-horizontal-outline"
              label="Type 2"
              value={data?.type2_decisions ?? 0}
              accent={theme.color.success}
            />
            <Kpi
              icon="flash-outline"
              label="Velocity"
              value={
                (data?.type2_decisions ?? 0) + (data?.artifacts ?? 0)
              }
              accent={theme.color.brand}
            />
          </View>

          <View style={styles.note}>
            <Ionicons name="information-circle-outline" size={16} color={theme.color.textDim} />
            <Text style={styles.noteText}>
              High Type 2 velocity + rising average PMF is the healthiest founder
              signal. Type 1 count should stay low.
            </Text>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

function Kpi({
  icon, label, value, accent,
}: { icon: any; label: string; value: number; accent?: string }) {
  return (
    <View style={styles.kpi} testID={`kpi-${label.toLowerCase()}`}>
      <View style={styles.kpiHead}>
        <Ionicons name={icon} size={14} color={accent ?? theme.color.textDim} />
        <Text style={[styles.kpiLabel, accent && { color: accent }]}>{label}</Text>
      </View>
      <Text style={styles.kpiValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.color.surface },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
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
  hero: {
    backgroundColor: theme.color.surface2,
    padding: theme.space.xl,
    borderRadius: theme.radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
    marginBottom: theme.space.lg,
  },
  heroLabel: {
    color: theme.color.textDim, letterSpacing: 1.5, fontSize: 10, fontWeight: "700",
  },
  heroValueRow: { flexDirection: "row", alignItems: "flex-end", marginTop: 6, marginBottom: theme.space.md },
  heroValue: {
    color: theme.color.text, fontSize: 56, fontWeight: "800", letterSpacing: -2,
  },
  heroUnit: {
    color: theme.color.textFaint, fontSize: theme.type.lg, marginLeft: 6, marginBottom: 10,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.color.surface4,
    overflow: "hidden",
    position: "relative",
  },
  progressFill: {
    position: "absolute", left: 0, top: 0, bottom: 0,
    backgroundColor: theme.color.brand,
    borderRadius: 4,
  },
  progressMarker: {
    position: "absolute", top: -3, bottom: -3, width: 2, backgroundColor: theme.color.warning,
  },
  heroHint: {
    color: theme.color.textFaint, fontSize: theme.type.sm, marginTop: 10, lineHeight: 18,
  },
  grid: {
    flexDirection: "row", flexWrap: "wrap", gap: theme.space.md,
  },
  kpi: {
    flexGrow: 1,
    flexBasis: "45%",
    backgroundColor: theme.color.surface2,
    borderRadius: theme.radius.md,
    padding: theme.space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  kpiHead: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 },
  kpiLabel: {
    color: theme.color.textDim, fontSize: 11, fontWeight: "700", letterSpacing: 0.5, textTransform: "uppercase",
  },
  kpiValue: { color: theme.color.text, fontSize: 28, fontWeight: "800", letterSpacing: -1 },
  note: {
    marginTop: theme.space.lg,
    flexDirection: "row",
    gap: 8,
    padding: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  noteText: {
    color: theme.color.textDim,
    fontSize: theme.type.sm,
    lineHeight: 18,
    flex: 1,
  },
});
