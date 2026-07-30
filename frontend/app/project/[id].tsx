import { useCallback, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import { theme } from "@/src/theme";
import { api, type Artifact, type Project } from "@/src/api";

type Tab = "plan" | "pmf" | "moat" | "premortem" | "growth";

const TABS: { key: Tab; label: string; icon: any }[] = [
  { key: "plan", label: "Plan", icon: "git-branch-outline" },
  { key: "pmf", label: "PMF", icon: "speedometer-outline" },
  { key: "moat", label: "Moats", icon: "shield-checkmark-outline" },
  { key: "premortem", label: "Pre-mortem", icon: "skull-outline" },
  { key: "growth", label: "Growth", icon: "trending-up-outline" },
];

export default function ProjectWorkspace() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [project, setProject] = useState<Project | null>(null);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [tab, setTab] = useState<Tab>("plan");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [generating, setGenerating] = useState<Tab | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [p, arts] = await Promise.all([
        api.getProject(id),
        api.listArtifacts(id),
      ]);
      setProject(p);
      setArtifacts(arts);
    } catch (e: any) {
      console.warn(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const artifactByKind = useMemo(() => {
    const m: Record<string, Artifact | undefined> = {};
    for (const a of artifacts) m[a.kind] = a;
    return m;
  }, [artifacts]);

  const generate = async (kind: Tab) => {
    if (!id) return;
    setGenerating(kind);
    setErr(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const a = await api.generateArtifact(id, kind);
      setArtifacts((prev) => [a, ...prev.filter((x) => x.kind !== kind)]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e: any) {
      setErr(e?.message ?? "Generation failed");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally {
      setGenerating(null);
    }
  };

  const deleteProject = async () => {
    if (!id) return;
    await api.deleteProject(id);
    router.back();
  };

  if (loading || !project) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.centered}>
          <ActivityIndicator color={theme.color.brand} />
        </View>
      </View>
    );
  }

  const current = artifactByKind[tab];

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={16}
          testID="workspace-back"
        >
          <Ionicons name="chevron-back" size={26} color={theme.color.text} />
        </Pressable>
        <View style={{ flex: 1, marginHorizontal: theme.space.md }}>
          <Text style={styles.eyebrow}>VENTURE</Text>
          <Text style={styles.title} numberOfLines={1}>{project.name}</Text>
        </View>
        <Pressable onPress={deleteProject} hitSlop={16} testID="workspace-delete">
          <Ionicons name="trash-outline" size={20} color={theme.color.textFaint} />
        </Pressable>
      </View>

      {/* Idea card */}
      <View style={styles.ideaCard}>
        <Text style={styles.ideaLabel}>THE IDEA</Text>
        <Text style={styles.ideaText}>{project.idea}</Text>
      </View>

      {/* Tab strip — horizontal scroll */}
      <View style={styles.tabRowWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabRow}
          testID="workspace-tab-scroll"
        >
          {TABS.map((t) => {
            const active = tab === t.key;
            return (
              <Pressable
                key={t.key}
                testID={`workspace-tab-${t.key}`}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setTab(t.key);
                }}
                style={[styles.tabChip, active && styles.tabChipActive]}
              >
                <Ionicons
                  name={t.icon}
                  size={14}
                  color={active ? theme.color.brandGlow : theme.color.textDim}
                />
                <Text style={[styles.tabChipText, active && styles.tabChipTextActive]}>
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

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
        {err && (
          <View style={styles.errBox}>
            <Ionicons name="warning-outline" size={16} color={theme.color.error} />
            <Text style={styles.errText}>{err}</Text>
          </View>
        )}

        {!current ? (
          <EmptyArtifact
            kind={tab}
            onGenerate={() => generate(tab)}
            loading={generating === tab}
          />
        ) : (
          <>
            <ArtifactView artifact={current} />
            <Pressable
              onPress={() => generate(tab)}
              disabled={generating === tab}
              testID={`regenerate-${tab}`}
              style={({ pressed }) => [
                styles.regenBtn,
                (pressed || generating === tab) && { opacity: 0.85 },
              ]}
            >
              {generating === tab ? (
                <ActivityIndicator color={theme.color.brand} />
              ) : (
                <>
                  <Ionicons name="refresh" size={16} color={theme.color.brand} />
                  <Text style={styles.regenBtnText}>Regenerate</Text>
                </>
              )}
            </Pressable>
          </>
        )}
      </ScrollView>
    </View>
  );
}

// -------------------------------------------------------------- Artifact views
function EmptyArtifact({
  kind, onGenerate, loading,
}: { kind: Tab; onGenerate: () => void; loading: boolean }) {
  const copy = {
    plan: {
      title: "Generate an execution plan",
      body: "A 4–5 phase roadmap with tasks, success metrics, and kill criteria.",
    },
    pmf: {
      title: "Score product-market fit",
      body: "Superhuman 40% framework with signal breakdown and next experiments.",
    },
    moat: {
      title: "Design the 10x moat matrix",
      body: "Rank network effects, data flywheels, switching costs, and cost scaling.",
    },
    premortem: {
      title: "Run a pre-mortem",
      body: "Assume the venture failed. Identify top failure modes and mitigations.",
    },
    growth: {
      title: "Design growth loops",
      body: "Self-sustaining viral, content, or retention loops with expected k-factor.",
    },
  }[kind];

  return (
    <View style={styles.emptyArtifact}>
      <View style={styles.emptyGlyph}>
        <Ionicons name="sparkles-outline" size={30} color={theme.color.brand} />
      </View>
      <Text style={styles.emptyTitle}>{copy.title}</Text>
      <Text style={styles.emptyBody}>{copy.body}</Text>
      <Pressable
        onPress={onGenerate}
        disabled={loading}
        testID={`generate-${kind}`}
        style={({ pressed }) => [
          styles.primaryBtn,
          (loading || pressed) && { opacity: 0.85 },
        ]}
      >
        {loading ? (
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
            <ActivityIndicator color="#fff" />
            <Text style={styles.primaryBtnText}>Reasoning…</Text>
          </View>
        ) : (
          <Text style={styles.primaryBtnText}>Generate</Text>
        )}
      </Pressable>
    </View>
  );
}

function ArtifactView({ artifact }: { artifact: Artifact }) {
  const c = artifact.content ?? {};
  switch (artifact.kind) {
    case "plan": return <PlanView content={c} />;
    case "pmf": return <PmfView content={c} />;
    case "moat": return <MoatView content={c} />;
    case "premortem": return <PremortemView content={c} />;
    case "growth": return <GrowthView content={c} />;
    default: return <RawJson content={c} />;
  }
}

function PlanView({ content }: { content: any }) {
  const phases: any[] = content?.phases ?? [];
  return (
    <View>
      {content?.north_star && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>NORTH STAR</Text>
          <Text style={styles.sectionBody}>{content.north_star}</Text>
        </View>
      )}
      {phases.map((p, i) => (
        <View key={i} style={styles.phase}>
          <View style={styles.phaseHead}>
            <View style={styles.phaseNumber}>
              <Text style={styles.phaseNumberText}>{p.number ?? i + 1}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.phaseTitle}>{p.title}</Text>
              <Text style={styles.phaseMeta}>
                {p.duration_weeks ? `${p.duration_weeks}w · ` : ""}{p.objective}
              </Text>
            </View>
          </View>
          {Array.isArray(p.tasks) && p.tasks.map((t: string, ti: number) => (
            <View key={ti} style={styles.taskRow}>
              <View style={styles.taskDot} />
              <Text style={styles.taskText}>{t}</Text>
            </View>
          ))}
          {p.success_metric && (
            <View style={styles.metric}>
              <Ionicons name="flag-outline" size={12} color={theme.color.brand} />
              <Text style={styles.metricText}>{p.success_metric}</Text>
            </View>
          )}
        </View>
      ))}
      {content?.kill_criteria && (
        <View style={[styles.section, { borderLeftColor: theme.color.error, borderLeftWidth: 2, paddingLeft: theme.space.md }]}>
          <Text style={[styles.sectionLabel, { color: theme.color.error }]}>KILL CRITERIA</Text>
          <Text style={styles.sectionBody}>{content.kill_criteria}</Text>
        </View>
      )}
    </View>
  );
}

function PmfView({ content }: { content: any }) {
  const score = typeof content?.score === "number" ? content.score : 0;
  const breakdown = content?.signal_breakdown ?? {};
  return (
    <View>
      <View style={styles.pmfDial}>
        <Text style={styles.pmfLabel}>PMF SCORE</Text>
        <Text style={styles.pmfValue}>{score}</Text>
        <Text style={styles.pmfVerdict}>{content?.verdict ?? ""}</Text>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.min(100, Math.max(0, score))}%` }]} />
          <View style={[styles.progressMarker, { left: "40%" }]} />
        </View>
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>SIGNAL BREAKDOWN</Text>
        {Object.entries(breakdown).map(([k, v]: any) => (
          <View key={k} style={styles.signalRow}>
            <Text style={styles.signalKey}>{humanize(k)}</Text>
            <View style={styles.signalBarTrack}>
              <View style={[styles.signalBarFill, { width: `${(Number(v) / 10) * 100}%` }]} />
            </View>
            <Text style={styles.signalValue}>{v}/10</Text>
          </View>
        ))}
      </View>
      {Array.isArray(content?.top_risks) && content.top_risks.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>TOP RISKS</Text>
          {content.top_risks.map((r: string, i: number) => (
            <BulletRow key={i} text={r} tint={theme.color.error} />
          ))}
        </View>
      )}
      {Array.isArray(content?.next_experiments) && content.next_experiments.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>NEXT EXPERIMENTS</Text>
          {content.next_experiments.map((r: string, i: number) => (
            <BulletRow key={i} text={r} tint={theme.color.success} />
          ))}
        </View>
      )}
    </View>
  );
}

function MoatView({ content }: { content: any }) {
  const moats: any[] = content?.moats ?? [];
  return (
    <View>
      {content?.moat_verdict && (
        <View style={styles.verdictBox}>
          <Text style={styles.verdictLabel}>VERDICT</Text>
          <Text style={styles.verdictValue}>{content.moat_verdict}</Text>
        </View>
      )}
      {moats.map((m, i) => (
        <View key={i} style={styles.moat}>
          <View style={styles.moatHead}>
            <Text style={styles.moatType}>{m.type}</Text>
            <Text style={styles.moatStrength}>{m.strength}/10</Text>
          </View>
          <View style={styles.strengthTrack}>
            <View style={[styles.strengthFill, { width: `${(Number(m.strength) / 10) * 100}%` }]} />
          </View>
          <Text style={styles.moatBody}>{m.how_it_works}</Text>
          {m.how_to_build && (
            <View style={styles.tacticBox}>
              <Ionicons name="hammer-outline" size={12} color={theme.color.brand} />
              <Text style={styles.tacticText}>{m.how_to_build}</Text>
            </View>
          )}
        </View>
      ))}
      {content?.primary_moat_recommendation && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>PRIORITIZE</Text>
          <Text style={styles.sectionBody}>{content.primary_moat_recommendation}</Text>
        </View>
      )}
    </View>
  );
}

function PremortemView({ content }: { content: any }) {
  const modes: any[] = content?.failure_modes ?? [];
  return (
    <View>
      {content?.top_kill_risk && (
        <View style={[styles.verdictBox, { borderColor: theme.color.error, backgroundColor: "#25100F" }]}>
          <Text style={[styles.verdictLabel, { color: theme.color.error }]}>TOP KILL RISK</Text>
          <Text style={styles.verdictValue}>{content.top_kill_risk}</Text>
        </View>
      )}
      {modes.map((m, i) => (
        <View key={i} style={styles.moat}>
          <View style={styles.moatHead}>
            <Text style={styles.moatType} numberOfLines={2}>{m.cause}</Text>
          </View>
          <View style={{ flexDirection: "row", gap: 6, marginBottom: theme.space.sm }}>
            <SeverityTag label={`P: ${m.probability}`} level={m.probability} />
            <SeverityTag label={`I: ${m.impact}`} level={m.impact} />
          </View>
          <View style={styles.tacticBox}>
            <Ionicons name="shield-outline" size={12} color={theme.color.success} />
            <Text style={styles.tacticText}>{m.mitigation}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function GrowthView({ content }: { content: any }) {
  const loops: any[] = content?.loops ?? [];
  return (
    <View>
      {content?.primary_loop && (
        <View style={styles.verdictBox}>
          <Text style={styles.verdictLabel}>BUILD FIRST</Text>
          <Text style={styles.verdictValue}>{content.primary_loop}</Text>
        </View>
      )}
      {loops.map((l, i) => (
        <View key={i} style={styles.moat}>
          <View style={styles.moatHead}>
            <Text style={styles.moatType}>{l.name}</Text>
            <View style={styles.loopTypeBadge}>
              <Text style={styles.loopTypeText}>{l.type}</Text>
            </View>
          </View>
          <LoopStep label="TRIGGER" text={l.trigger} />
          <LoopStep label="ACTION" text={l.action} />
          <LoopStep label="REWARD" text={l.reward} />
          <LoopStep label="REINVESTMENT" text={l.reinvestment} />
          {l.expected_k_factor && (
            <View style={styles.tacticBox}>
              <Ionicons name="analytics-outline" size={12} color={theme.color.brand} />
              <Text style={styles.tacticText}>Expected K-factor: {l.expected_k_factor}</Text>
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

function LoopStep({ label, text }: { label: string; text: string }) {
  return (
    <View style={styles.loopStep}>
      <Text style={styles.loopStepLabel}>{label}</Text>
      <Text style={styles.loopStepText}>{text}</Text>
    </View>
  );
}

function SeverityTag({ label, level }: { label: string; level: string }) {
  const tone =
    level === "High" ? theme.color.error :
    level === "Medium" ? theme.color.warning :
    theme.color.textDim;
  return (
    <View style={[styles.severityTag, { borderColor: tone }]}>
      <Text style={[styles.severityText, { color: tone }]}>{label}</Text>
    </View>
  );
}

function BulletRow({ text, tint }: { text: string; tint: string }) {
  return (
    <View style={styles.bulletRow}>
      <View style={[styles.bulletDot, { backgroundColor: tint }]} />
      <Text style={styles.bulletText}>{text}</Text>
    </View>
  );
}

function RawJson({ content }: { content: any }) {
  return <Text style={styles.mono}>{JSON.stringify(content, null, 2)}</Text>;
}

function humanize(k: string) {
  return k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

// -------------------------------------------------------------- Styles
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.color.surface },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: {
    paddingHorizontal: theme.space.lg,
    paddingTop: theme.space.md,
    paddingBottom: theme.space.md,
    flexDirection: "row",
    alignItems: "center",
  },
  eyebrow: {
    color: theme.color.brand, letterSpacing: 2, fontSize: 10, fontWeight: "700",
  },
  title: {
    color: theme.color.text, fontSize: theme.type.xxl, fontWeight: "700", letterSpacing: -0.3,
    marginTop: 2,
  },
  ideaCard: {
    marginHorizontal: theme.space.lg,
    padding: theme.space.md,
    backgroundColor: theme.color.surface2,
    borderRadius: theme.radius.md,
    borderLeftWidth: 2,
    borderLeftColor: theme.color.brand,
    marginBottom: theme.space.md,
  },
  ideaLabel: {
    color: theme.color.textDim, fontSize: 10, fontWeight: "700", letterSpacing: 1.5, marginBottom: 4,
  },
  ideaText: { color: theme.color.text, fontSize: theme.type.base, lineHeight: 20 },

  tabRowWrap: { height: 56, justifyContent: "center" },
  tabRow: { paddingHorizontal: theme.space.lg, gap: theme.space.sm, alignItems: "center" },
  tabChip: {
    height: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: theme.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface2,
    flexShrink: 0,
  },
  tabChipActive: {
    backgroundColor: theme.color.brandSoft,
    borderColor: theme.color.brand,
  },
  tabChipText: { color: theme.color.textDim, fontSize: 12, fontWeight: "600" },
  tabChipTextActive: { color: theme.color.brandGlow },

  errBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: "#25100F",
    marginBottom: theme.space.md,
  },
  errText: { color: theme.color.error, fontSize: theme.type.sm, flex: 1 },

  emptyArtifact: {
    alignItems: "center",
    paddingVertical: theme.space.xxxl,
    paddingHorizontal: theme.space.lg,
  },
  emptyGlyph: {
    width: 72, height: 72, borderRadius: theme.radius.lg,
    backgroundColor: theme.color.brandSoft,
    alignItems: "center", justifyContent: "center",
    marginBottom: theme.space.lg,
  },
  emptyTitle: { color: theme.color.text, fontSize: theme.type.xl, fontWeight: "700", marginBottom: 6 },
  emptyBody: {
    color: theme.color.textDim, fontSize: theme.type.base,
    textAlign: "center", lineHeight: 20, marginBottom: theme.space.xl,
  },

  primaryBtn: {
    backgroundColor: theme.color.brand,
    paddingVertical: 14, paddingHorizontal: theme.space.xl,
    borderRadius: theme.radius.md, alignItems: "center", justifyContent: "center",
    minWidth: 200,
  },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: theme.type.lg },
  regenBtn: {
    marginTop: theme.space.lg,
    flexDirection: "row",
    alignSelf: "center",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.brandSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.brand,
  },
  regenBtnText: { color: theme.color.brand, fontWeight: "700", fontSize: theme.type.sm },

  section: { marginBottom: theme.space.lg },
  sectionLabel: {
    color: theme.color.textDim, fontSize: 10, fontWeight: "700", letterSpacing: 1.5, marginBottom: theme.space.sm,
  },
  sectionBody: { color: theme.color.text, fontSize: theme.type.base, lineHeight: 22 },

  phase: {
    padding: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
    marginBottom: theme.space.md,
  },
  phaseHead: { flexDirection: "row", gap: 10, alignItems: "flex-start", marginBottom: theme.space.sm },
  phaseNumber: {
    width: 26, height: 26, borderRadius: 13, backgroundColor: theme.color.brand,
    alignItems: "center", justifyContent: "center",
  },
  phaseNumberText: { color: "#fff", fontSize: 13, fontWeight: "800" },
  phaseTitle: { color: theme.color.text, fontSize: theme.type.lg, fontWeight: "700" },
  phaseMeta: { color: theme.color.textDim, fontSize: theme.type.sm, marginTop: 2, lineHeight: 18 },
  taskRow: { flexDirection: "row", gap: 8, marginBottom: 6, alignItems: "flex-start" },
  taskDot: {
    width: 5, height: 5, borderRadius: 2.5, backgroundColor: theme.color.textFaint, marginTop: 8,
  },
  taskText: { color: theme.color.textDim, fontSize: theme.type.sm, flex: 1, lineHeight: 20 },
  metric: {
    flexDirection: "row", alignItems: "center", gap: 6, marginTop: theme.space.sm,
    padding: 8, borderRadius: theme.radius.sm, backgroundColor: theme.color.brandSoft,
  },
  metricText: { color: theme.color.brandGlow, fontSize: theme.type.sm, flex: 1 },

  pmfDial: {
    alignItems: "center",
    paddingVertical: theme.space.xl,
    backgroundColor: theme.color.surface2,
    borderRadius: theme.radius.lg,
    marginBottom: theme.space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  pmfLabel: { color: theme.color.textDim, fontSize: 10, letterSpacing: 2, fontWeight: "700" },
  pmfValue: { color: theme.color.brand, fontSize: 96, fontWeight: "800", letterSpacing: -4, lineHeight: 100 },
  pmfVerdict: { color: theme.color.text, fontSize: theme.type.lg, fontWeight: "700", marginBottom: theme.space.md },
  progressTrack: {
    width: "80%", height: 8, borderRadius: 4,
    backgroundColor: theme.color.surface4, overflow: "hidden", position: "relative",
  },
  progressFill: {
    position: "absolute", left: 0, top: 0, bottom: 0,
    backgroundColor: theme.color.brand, borderRadius: 4,
  },
  progressMarker: {
    position: "absolute", top: -3, bottom: -3, width: 2, backgroundColor: theme.color.warning,
  },
  signalRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  signalKey: { color: theme.color.textDim, fontSize: theme.type.sm, flex: 1.4 },
  signalBarTrack: {
    flex: 2, height: 6, borderRadius: 3, backgroundColor: theme.color.surface4, overflow: "hidden",
  },
  signalBarFill: { height: "100%", backgroundColor: theme.color.brand },
  signalValue: { color: theme.color.text, fontSize: theme.type.sm, width: 44, textAlign: "right", fontWeight: "600" },

  bulletRow: { flexDirection: "row", gap: 8, marginBottom: 6, alignItems: "flex-start" },
  bulletDot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 8 },
  bulletText: { color: theme.color.text, fontSize: theme.type.base, flex: 1, lineHeight: 20 },

  verdictBox: {
    padding: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.brandSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.brand,
    marginBottom: theme.space.lg,
  },
  verdictLabel: { color: theme.color.brandGlow, fontSize: 10, fontWeight: "700", letterSpacing: 1.5 },
  verdictValue: { color: theme.color.text, fontSize: theme.type.lg, fontWeight: "700", marginTop: 4 },

  moat: {
    padding: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
    marginBottom: theme.space.md,
  },
  moatHead: {
    flexDirection: "row", justifyContent: "space-between",
    alignItems: "center", marginBottom: theme.space.sm, gap: theme.space.md,
  },
  moatType: { color: theme.color.text, fontSize: theme.type.lg, fontWeight: "700", flex: 1 },
  moatStrength: { color: theme.color.brand, fontSize: theme.type.base, fontWeight: "700" },
  strengthTrack: {
    height: 4, borderRadius: 2, backgroundColor: theme.color.surface4,
    overflow: "hidden", marginBottom: theme.space.sm,
  },
  strengthFill: { height: "100%", backgroundColor: theme.color.brand },
  moatBody: { color: theme.color.textDim, fontSize: theme.type.sm, lineHeight: 20 },
  tacticBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    marginTop: theme.space.sm,
    padding: theme.space.sm,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.color.surface,
  },
  tacticText: { color: theme.color.text, fontSize: theme.type.sm, flex: 1, lineHeight: 20 },

  loopStep: {
    borderLeftWidth: 2,
    borderLeftColor: theme.color.brand,
    paddingLeft: theme.space.md,
    paddingVertical: 4,
    marginBottom: 6,
  },
  loopStepLabel: {
    color: theme.color.brand, fontSize: 9, fontWeight: "700", letterSpacing: 1.5,
  },
  loopStepText: { color: theme.color.text, fontSize: theme.type.sm, marginTop: 2, lineHeight: 20 },
  loopTypeBadge: {
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: theme.radius.pill,
    backgroundColor: theme.color.brandSoft,
  },
  loopTypeText: { color: theme.color.brandGlow, fontSize: 10, fontWeight: "700", letterSpacing: 1 },
  severityTag: {
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: theme.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  severityText: { fontSize: 10, fontWeight: "700", letterSpacing: 0.5 },

  mono: {
    color: theme.color.textDim,
    fontFamily: "Courier",
    fontSize: 11,
  },
});
