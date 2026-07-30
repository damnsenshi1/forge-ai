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
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";

import { theme } from "@/src/theme";
import { api, type Project, type Stage } from "@/src/api";
import { t, useLocale, relativeTime, upper } from "@/src/i18n";

const STAGES: Stage[] = ["ideation", "prototype", "beta", "launched"];
const stageLabel = (s: Stage) => t(`stages.${s}`);

export default function VenturesScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  useLocale();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await api.listProjects();
      setProjects(list);
    } catch (e) {
      console.warn("load projects failed", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>{t("brand.eyebrow")}</Text>
          <Text style={styles.title}>{t("ventures.title")}</Text>
        </View>
        <View style={styles.headerBadge}>
          <View style={styles.pulse} />
          <Text style={styles.headerBadgeText}>
            {t("ventures.activeCount", { count: projects.length })}
          </Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={theme.color.brand} />
        </View>
      ) : projects.length === 0 ? (
        <EmptyState onCreate={() => setShowCreate(true)} />
      ) : (
        <FlatList
          data={projects}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{
            paddingHorizontal: theme.space.lg,
            paddingBottom: 140,
            paddingTop: theme.space.md,
          }}
          ItemSeparatorComponent={() => <View style={{ height: theme.space.md }} />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.color.brand}
            />
          }
          renderItem={({ item }) => (
            <Pressable
              testID={`project-card-${item.id}`}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                router.push(`/project/${item.id}`);
              }}
              style={({ pressed }) => [
                styles.card,
                pressed && { transform: [{ scale: 0.985 }], opacity: 0.9 },
              ]}
            >
              <View style={styles.cardTopRow}>
                <View style={styles.stageChip}>
                  <Text style={styles.stageChipText}>{upper(stageLabel(item.stage))}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.color.textFaint} />
              </View>
              <Text style={styles.cardTitle} numberOfLines={1}>{item.name}</Text>
              <Text style={styles.cardIdea} numberOfLines={2}>{item.idea}</Text>
              <View style={styles.cardFooter}>
                <Ionicons name="time-outline" size={12} color={theme.color.textFaint} />
                <Text style={styles.cardFooterText}>
                  {t("ventures.updated", { time: relativeTime(item.updated_at) })}
                </Text>
              </View>
            </Pressable>
          )}
        />
      )}

      <View style={[styles.fabWrap, { bottom: 96, pointerEvents: "box-none" }]}>
        <Pressable
          testID="new-venture-fab"
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            setShowCreate(true);
          }}
          style={({ pressed }) => [
            styles.fab,
            pressed && { transform: [{ scale: 0.97 }] },
          ]}
        >
          <BlurView tint="dark" intensity={90} style={StyleSheet.absoluteFill} />
          <View style={styles.fabInner}>
            <Ionicons name="add" size={20} color={theme.color.text} />
            <Text style={styles.fabText}>{t("ventures.new")}</Text>
          </View>
        </Pressable>
      </View>

      <CreateProjectModal
        visible={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={(p) => {
          setShowCreate(false);
          setProjects((prev) => [p, ...prev]);
          router.push(`/project/${p.id}`);
        }}
      />
    </View>
  );
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyGlyph}>
        <Ionicons name="rocket-outline" size={40} color={theme.color.brand} />
      </View>
      <Text style={styles.emptyTitle}>{t("ventures.emptyTitle")}</Text>
      <Text style={styles.emptyBody}>{t("ventures.emptyBody")}</Text>
      <Pressable
        testID="empty-create-button"
        onPress={onCreate}
        style={({ pressed }) => [
          styles.primaryBtn,
          pressed && { opacity: 0.85 },
        ]}
      >
        <Text style={styles.primaryBtnText}>{t("ventures.startVenture")}</Text>
      </Pressable>
    </View>
  );
}

function CreateProjectModal({
  visible,
  onClose,
  onCreated,
}: {
  visible: boolean;
  onClose: () => void;
  onCreated: (p: Project) => void;
}) {
  const [name, setName] = useState("");
  const [idea, setIdea] = useState("");
  const [stage, setStage] = useState<Stage>("ideation");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    if (!name.trim() || !idea.trim()) {
      setErr(t("errors.bothRequired"));
      return;
    }
    setSubmitting(true);
    setErr(null);
    try {
      const p = await api.createProject({ name: name.trim(), idea: idea.trim(), stage });
      setName("");
      setIdea("");
      setStage("ideation");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onCreated(p);
    } catch (e: any) {
      setErr(e?.message ?? t("errors.createFailed"));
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
          <Text style={styles.sheetTitle}>{t("ventures.new")}</Text>
          <Text style={styles.sheetSubtitle}>{t("ventures.newSubtitle")}</Text>

          <Text style={styles.label}>{t("common.name")}</Text>
          <TextInput
            testID="new-venture-name-input"
            value={name}
            onChangeText={setName}
            placeholder={t("ventures.namePlaceholder")}
            placeholderTextColor={theme.color.textFaint}
            style={styles.input}
            maxLength={80}
          />

          <Text style={styles.label}>{t("common.idea")}</Text>
          <TextInput
            testID="new-venture-idea-input"
            value={idea}
            onChangeText={setIdea}
            placeholder={t("ventures.ideaPlaceholder")}
            placeholderTextColor={theme.color.textFaint}
            style={[styles.input, styles.inputMultiline]}
            multiline
            maxLength={500}
          />

          <Text style={styles.label}>{t("common.stage")}</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: theme.space.sm, paddingVertical: 2 }}
          >
            {STAGES.map((s) => (
              <Pressable
                key={s}
                testID={`stage-chip-${s}`}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setStage(s);
                }}
                style={[styles.chip, stage === s && styles.chipActive]}
              >
                <Text style={[styles.chipText, stage === s && styles.chipTextActive]}>
                  {stageLabel(s)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          {err && <Text style={styles.err} testID="new-venture-error">{err}</Text>}

          <View style={styles.sheetActions}>
            <Pressable
              testID="new-venture-cancel"
              onPress={onClose}
              style={({ pressed }) => [
                styles.secondaryBtn,
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text style={styles.secondaryBtnText}>{t("common.cancel")}</Text>
            </Pressable>
            <Pressable
              testID="new-venture-submit"
              onPress={submit}
              disabled={submitting}
              style={({ pressed }) => [
                styles.primaryBtn,
                { flex: 1 },
                (submitting || pressed) && { opacity: 0.8 },
              ]}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryBtnText}>{t("ventures.create")}</Text>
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
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.color.divider,
  },
  eyebrow: {
    color: theme.color.brand, letterSpacing: 2, fontSize: 10, fontWeight: "700",
    marginBottom: 2,
  },
  title: {
    color: theme.color.text, fontSize: theme.type.xxxl, fontWeight: "700",
    letterSpacing: -0.5,
  },
  headerBadge: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: theme.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.borderStrong,
    backgroundColor: theme.color.surface2,
  },
  pulse: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.color.success },
  headerBadgeText: { color: theme.color.textDim, fontSize: 11, fontWeight: "600" },

  card: {
    backgroundColor: theme.color.surface2,
    borderRadius: theme.radius.lg,
    padding: theme.space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  cardTopRow: {
    flexDirection: "row", justifyContent: "space-between",
    alignItems: "center", marginBottom: theme.space.md,
  },
  stageChip: {
    paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.brandSoft,
  },
  stageChipText: {
    color: theme.color.brandGlow, fontSize: 10, fontWeight: "700",
    letterSpacing: 0.5,
  },
  cardTitle: {
    color: theme.color.text, fontSize: theme.type.xl, fontWeight: "700", letterSpacing: -0.3,
  },
  cardIdea: {
    color: theme.color.textDim, fontSize: theme.type.base, marginTop: 6, lineHeight: 20,
  },
  cardFooter: {
    flexDirection: "row", alignItems: "center", gap: 4, marginTop: theme.space.md,
  },
  cardFooterText: { color: theme.color.textFaint, fontSize: 11 },

  empty: {
    flex: 1, alignItems: "center", justifyContent: "center",
    paddingHorizontal: theme.space.xl,
  },
  emptyGlyph: {
    width: 76, height: 76, borderRadius: theme.radius.lg,
    backgroundColor: theme.color.brandSoft,
    alignItems: "center", justifyContent: "center", marginBottom: theme.space.lg,
  },
  emptyTitle: {
    color: theme.color.text, fontSize: theme.type.xxl, fontWeight: "700",
    marginBottom: theme.space.sm, textAlign: "center",
  },
  emptyBody: {
    color: theme.color.textDim, fontSize: theme.type.base,
    textAlign: "center", lineHeight: 20, marginBottom: theme.space.xl,
  },

  fabWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  fab: {
    borderRadius: theme.radius.pill, overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.borderStrong,
  },
  fabInner: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 18, paddingVertical: 12,
    backgroundColor: "rgba(20,20,20,0.6)",
  },
  fabText: { color: theme.color.text, fontWeight: "600", fontSize: theme.type.base },

  modalRoot: { flex: 1, justifyContent: "flex-end" },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    backgroundColor: theme.color.surface2,
    borderTopLeftRadius: 28, borderTopRightRadius: 28,
    padding: theme.space.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.borderStrong,
    gap: 6,
  },
  sheetHandle: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: theme.color.surface4,
    alignSelf: "center", marginBottom: theme.space.md,
  },
  sheetTitle: {
    color: theme.color.text, fontSize: theme.type.xxl, fontWeight: "700", letterSpacing: -0.3,
  },
  sheetSubtitle: {
    color: theme.color.textDim, fontSize: theme.type.base, lineHeight: 20,
    marginBottom: theme.space.md,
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
  inputMultiline: { minHeight: 90, textAlignVertical: "top" },
  chip: {
    paddingHorizontal: theme.space.md,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  chipActive: {
    backgroundColor: theme.color.brandSoft,
    borderColor: theme.color.brand,
  },
  chipText: { color: theme.color.textDim, fontSize: 12, fontWeight: "600" },
  chipTextActive: { color: theme.color.brandGlow },
  err: { color: theme.color.error, fontSize: theme.type.base, marginTop: theme.space.md },
  sheetActions: {
    flexDirection: "row", gap: theme.space.md, marginTop: theme.space.xl,
  },
  primaryBtn: {
    backgroundColor: theme.color.brand,
    paddingVertical: 14, paddingHorizontal: theme.space.xl,
    borderRadius: theme.radius.md,
    alignItems: "center", justifyContent: "center",
  },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: theme.type.lg },
  secondaryBtn: {
    paddingVertical: 14, paddingHorizontal: theme.space.xl,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  secondaryBtnText: { color: theme.color.text, fontWeight: "600", fontSize: theme.type.lg },
});
