import { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  RefreshControl,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import { theme } from "@/src/theme";
import { api, type Decision } from "@/src/api";

type Filter = "all" | "type1" | "type2";

export default function JournalScreen() {
  const insets = useSafeAreaInsets();
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [showLog, setShowLog] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await api.listDecisions();
      setDecisions(list);
    } catch (e) {
      console.warn("load decisions", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filtered = decisions.filter((d) =>
    filter === "all" ? true : d.decision_type === filter
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>DECISIONS</Text>
          <Text style={styles.title}>Journal</Text>
        </View>
        <Pressable
          testID="log-decision-button"
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            setShowLog(true);
          }}
          style={({ pressed }) => [styles.logBtn, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={styles.logBtnText}>Log</Text>
        </Pressable>
      </View>

      {/* Filter chip row — sticky-header chrome */}
      <View style={styles.chipRowWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {(["all", "type1", "type2"] as Filter[]).map((f) => (
            <Pressable
              key={f}
              testID={`journal-filter-${f}`}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setFilter(f);
              }}
              style={[styles.chip, filter === f && styles.chipActive]}
            >
              <Text
                style={[styles.chipText, filter === f && styles.chipTextActive]}
              >
                {f === "all" ? "All" : f === "type1" ? "Type 1 · Irreversible" : "Type 2 · Reversible"}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={theme.color.brand} />
        </View>
      ) : filtered.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyGlyph}>
            <Ionicons name="book-outline" size={36} color={theme.color.brand} />
          </View>
          <Text style={styles.emptyTitle}>No decisions yet</Text>
          <Text style={styles.emptyBody}>
            Log your first Type 1 or Type 2 decision. The AI will critique your
            blind spots.
          </Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(d) => d.id}
          contentContainerStyle={{
            paddingHorizontal: theme.space.lg,
            paddingBottom: 140,
            paddingTop: theme.space.md,
          }}
          ItemSeparatorComponent={() => (
            <View style={{ height: theme.space.md }} />
          )}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load();
              }}
              tintColor={theme.color.brand}
            />
          }
          renderItem={({ item }) => <DecisionCard d={item} onDelete={load} />}
        />
      )}

      <LogDecisionModal
        visible={showLog}
        onClose={() => setShowLog(false)}
        onLogged={(d) => {
          setShowLog(false);
          setDecisions((prev) => [d, ...prev]);
        }}
      />
    </View>
  );
}

function DecisionCard({ d, onDelete }: { d: Decision; onDelete: () => void }) {
  const isType1 = d.decision_type === "type1";
  return (
    <View
      testID={`decision-card-${d.id}`}
      style={[styles.card, isType1 && styles.cardType1]}
    >
      <View style={styles.decisionTopRow}>
        <View
          style={[
            styles.typeBadge,
            { backgroundColor: isType1 ? "#3D1013" : "#0F3824" },
          ]}
        >
          <View
            style={[
              styles.typeDot,
              { backgroundColor: isType1 ? theme.color.error : theme.color.success },
            ]}
          />
          <Text
            style={[
              styles.typeBadgeText,
              { color: isType1 ? "#FFB3A0" : "#9BE7C4" },
            ]}
          >
            {isType1 ? "TYPE 1 · IRREVERSIBLE" : "TYPE 2 · REVERSIBLE"}
          </Text>
        </View>
        <Pressable
          onPress={async () => {
            await api.deleteDecision(d.id);
            onDelete();
          }}
          hitSlop={12}
        >
          <Ionicons name="trash-outline" size={16} color={theme.color.textFaint} />
        </Pressable>
      </View>
      <Text style={styles.decisionTitle}>{d.title}</Text>
      <Text style={styles.decisionContext}>{d.context}</Text>
      {d.ai_critique && (
        <View style={styles.critique}>
          <Text style={styles.critiqueLabel}>CO-FOUNDER CRITIQUE</Text>
          <Text style={styles.critiqueText}>{d.ai_critique}</Text>
        </View>
      )}
    </View>
  );
}

function LogDecisionModal({
  visible,
  onClose,
  onLogged,
}: {
  visible: boolean;
  onClose: () => void;
  onLogged: (d: Decision) => void;
}) {
  const [title, setTitle] = useState("");
  const [context, setContext] = useState("");
  const [type, setType] = useState<"type1" | "type2">("type2");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    if (!title.trim() || !context.trim()) {
      setErr("Both fields are required.");
      return;
    }
    setSubmitting(true);
    setErr(null);
    try {
      const d = await api.logDecision({
        title: title.trim(),
        context: context.trim(),
        decision_type: type,
      });
      setTitle("");
      setContext("");
      setType("type2");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onLogged(d);
    } catch (e: any) {
      setErr(e?.message ?? "Failed to log.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.modalRoot}
      >
        <Pressable style={styles.modalBackdrop} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>Log a Decision</Text>
          <Text style={styles.sheetSubtitle}>
            Classify by reversibility. Type 2 decisions should be made fast.
          </Text>

          <Text style={styles.label}>Decision</Text>
          <TextInput
            testID="decision-title-input"
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Move billing from Stripe to Paddle"
            placeholderTextColor={theme.color.textFaint}
            style={styles.input}
            maxLength={120}
          />

          <Text style={styles.label}>Context</Text>
          <TextInput
            testID="decision-context-input"
            value={context}
            onChangeText={setContext}
            placeholder="Why now? What are the tradeoffs?"
            placeholderTextColor={theme.color.textFaint}
            style={[styles.input, { minHeight: 80, textAlignVertical: "top" }]}
            multiline
            maxLength={500}
          />

          <Text style={styles.label}>Type</Text>
          <View style={{ flexDirection: "row", gap: theme.space.sm }}>
            {(["type2", "type1"] as const).map((t) => (
              <Pressable
                key={t}
                testID={`decision-type-${t}`}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setType(t);
                }}
                style={[
                  styles.typePick,
                  type === t && styles.typePickActive,
                ]}
              >
                <Text
                  style={[
                    styles.typePickTitle,
                    type === t && { color: theme.color.text },
                  ]}
                >
                  {t === "type1" ? "Type 1" : "Type 2"}
                </Text>
                <Text style={styles.typePickSub}>
                  {t === "type1" ? "Irreversible" : "Reversible"}
                </Text>
              </Pressable>
            ))}
          </View>

          {err && <Text style={styles.err}>{err}</Text>}

          <View style={styles.sheetActions}>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [
                styles.secondaryBtn,
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text style={styles.secondaryBtnText}>Cancel</Text>
            </Pressable>
            <Pressable
              testID="decision-submit"
              onPress={submit}
              disabled={submitting}
              style={({ pressed }) => [
                styles.primaryBtn,
                { flex: 1 },
                (submitting || pressed) && { opacity: 0.85 },
              ]}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryBtnText}>Log & Critique</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.color.surface },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: {
    paddingHorizontal: theme.space.lg,
    paddingTop: theme.space.md,
    paddingBottom: theme.space.md,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  eyebrow: {
    color: theme.color.brand,
    letterSpacing: 2,
    fontSize: 10,
    fontWeight: "700",
    marginBottom: 2,
  },
  title: {
    color: theme.color.text,
    fontSize: theme.type.xxxl,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  logBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: theme.color.brand,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
  },
  logBtnText: { color: "#fff", fontWeight: "700", fontSize: 12 },

  chipRowWrap: {
    height: 56,
    justifyContent: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.color.divider,
  },
  chipRow: { paddingHorizontal: theme.space.lg, gap: theme.space.sm, alignItems: "center" },
  chip: {
    height: 36,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: theme.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface2,
    flexShrink: 0,
  },
  chipActive: {
    backgroundColor: theme.color.brandSoft,
    borderColor: theme.color.brand,
  },
  chipText: { color: theme.color.textDim, fontSize: 12, fontWeight: "600" },
  chipTextActive: { color: theme.color.brandGlow },

  card: {
    backgroundColor: theme.color.surface2,
    borderRadius: theme.radius.lg,
    padding: theme.space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  cardType1: {
    borderColor: "#4B1620",
  },
  decisionTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: theme.space.md,
  },
  typeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
  },
  typeDot: { width: 6, height: 6, borderRadius: 3 },
  typeBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  decisionTitle: {
    color: theme.color.text,
    fontSize: theme.type.lg,
    fontWeight: "700",
    marginBottom: 4,
  },
  decisionContext: {
    color: theme.color.textDim,
    fontSize: theme.type.base,
    lineHeight: 20,
  },
  critique: {
    marginTop: theme.space.md,
    padding: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface,
    borderLeftWidth: 2,
    borderLeftColor: theme.color.brand,
  },
  critiqueLabel: {
    color: theme.color.brand,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1,
    marginBottom: 6,
  },
  critiqueText: {
    color: theme.color.text,
    fontSize: theme.type.base,
    lineHeight: 20,
  },

  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.space.xl,
  },
  emptyGlyph: {
    width: 76,
    height: 76,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.brandSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: theme.space.lg,
  },
  emptyTitle: {
    color: theme.color.text,
    fontSize: theme.type.xxl,
    fontWeight: "700",
    marginBottom: theme.space.sm,
  },
  emptyBody: {
    color: theme.color.textDim,
    fontSize: theme.type.base,
    textAlign: "center",
    lineHeight: 20,
  },

  modalRoot: { flex: 1, justifyContent: "flex-end" },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    backgroundColor: theme.color.surface2,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: theme.space.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.borderStrong,
  },
  sheetHandle: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: theme.color.surface4,
    alignSelf: "center",
    marginBottom: theme.space.md,
  },
  sheetTitle: { color: theme.color.text, fontSize: theme.type.xxl, fontWeight: "700" },
  sheetSubtitle: {
    color: theme.color.textDim,
    fontSize: theme.type.base,
    marginBottom: theme.space.md,
    lineHeight: 20,
  },
  label: {
    color: theme.color.textDim, fontSize: 11, fontWeight: "700",
    letterSpacing: 1, marginTop: theme.space.md, marginBottom: 6,
    textTransform: "uppercase",
  },
  input: {
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.md,
    color: theme.color.text,
    fontSize: theme.type.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  typePick: {
    flex: 1,
    padding: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  typePickActive: {
    borderColor: theme.color.brand,
    backgroundColor: theme.color.brandSoft,
  },
  typePickTitle: {
    color: theme.color.textDim,
    fontSize: theme.type.lg,
    fontWeight: "700",
  },
  typePickSub: {
    color: theme.color.textFaint,
    fontSize: theme.type.sm,
    marginTop: 2,
  },
  err: { color: theme.color.error, fontSize: theme.type.base, marginTop: theme.space.md },
  sheetActions: {
    flexDirection: "row",
    gap: theme.space.md,
    marginTop: theme.space.xl,
  },
  primaryBtn: {
    backgroundColor: theme.color.brand,
    paddingVertical: 14,
    paddingHorizontal: theme.space.xl,
    borderRadius: theme.radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: theme.type.lg },
  secondaryBtn: {
    paddingVertical: 14,
    paddingHorizontal: theme.space.xl,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  secondaryBtnText: { color: theme.color.text, fontWeight: "600", fontSize: theme.type.lg },
});
