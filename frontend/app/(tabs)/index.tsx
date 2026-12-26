import { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  RefreshControl,
  ActivityIndicator,
  ScrollView,
  TextInput,
  Modal,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";

import { theme } from "@/src/theme";
import { api, type Project } from "@/src/api";
import { t, useLocale, relativeTime } from "@/src/i18n";

const SUGGESTIONS: { key: string; icon: any }[] = [
  { key: "crm", icon: "people-outline" },
  { key: "api", icon: "cloud-outline" },
  { key: "portfolio", icon: "person-circle-outline" },
  { key: "flutter", icon: "phone-portrait-outline" },
  { key: "ecommerce", icon: "cart-outline" },
  { key: "auth", icon: "lock-closed-outline" },
];

export default function ChatsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  useLocale();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [actionTarget, setActionTarget] = useState<Project | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Project | null>(null);

  const load = useCallback(async () => {
    try {
      setProjects(await api.listProjects({
        q: query.trim() || undefined,
        archived: showArchived,
      }));
      setErr(null);
    } catch (e: any) {
      setErr(e?.message ?? t("errors.loadFailed"));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [query, showArchived]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  useEffect(() => {
    const h = setTimeout(load, 250);
    return () => clearTimeout(h);
  }, [load]);

  const toggleArchive = async (p: Project) => {
    setActionTarget(null);
    try {
      await api.updateProject(p.id, { archived: !p.archived });
      load();
    } catch (e: any) {
      setErr(e?.message ?? t("errors.generic"));
    }
  };

  const doDelete = async (p: Project) => {
    setConfirmDelete(null);
    try {
      await api.deleteProject(p.id);
      load();
    } catch (e: any) {
      setErr(e?.message ?? t("errors.generic"));
    }
  };

  const startProject = async (seed?: string) => {
    if (creating) return;
    setCreating(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const p = await api.createProject(seed);
      router.push({ pathname: `/project/${p.id}`, params: { seed: seed ?? "" } } as any);
    } catch (e: any) {
      setErr(e?.message ?? t("errors.generic"));
    } finally {
      setCreating(false);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>{t("brand.eyebrow")}</Text>
          <Text style={styles.title}>{t("chats.title")}</Text>
        </View>
        <View style={styles.headerBadge}>
          <View style={styles.pulse} />
          <Text style={styles.headerBadgeText}>{t("brand.tagline")}</Text>
        </View>
      </View>

      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color={theme.color.textFaint} />
          <TextInput
            testID="chats-search"
            value={query}
            onChangeText={setQuery}
            placeholder={t("chats.search")}
            placeholderTextColor={theme.color.textFaint}
            style={styles.searchInput}
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery("")} hitSlop={8}>
              <Ionicons name="close-circle" size={16} color={theme.color.textFaint} />
            </Pressable>
          )}
        </View>
        <Pressable
          testID="chats-archive-toggle"
          onPress={() => { setShowArchived((v) => !v); setLoading(true); }}
          style={[styles.archiveToggle, showArchived && styles.archiveToggleActive]}
        >
          <Ionicons
            name="archive-outline"
            size={16}
            color={showArchived ? theme.color.brandGlow : theme.color.textDim}
          />
        </Pressable>
      </View>

      {err && (
        <Pressable testID="list-error" onPress={() => { setLoading(true); load(); }} style={styles.errBox}>
          <Ionicons name="warning-outline" size={16} color={theme.color.error} />
          <Text style={styles.errText}>{err}</Text>
          <Text style={[styles.errText, { flex: 0, fontWeight: "700" }]}>{t("common.retry")}</Text>
        </Pressable>
      )}

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={theme.color.brand} />
        </View>
      ) : err && projects.length === 0 ? null : projects.length === 0 ? (
        query.trim() || showArchived ? (
          <View style={styles.centered}>
            <Text style={styles.noResults}>
              {showArchived ? t("chats.noArchived") : t("chats.noResults")}
            </Text>
          </View>
        ) : (
          <EmptyState onStart={startProject} creating={creating} />
        )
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
              onRefresh={() => { setRefreshing(true); load(); }}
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
              onLongPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                setActionTarget(item);
              }}
              style={({ pressed }) => [
                styles.card,
                pressed && { transform: [{ scale: 0.985 }], opacity: 0.9 },
              ]}
            >
              <View style={styles.cardTopRow}>
                <View style={styles.iconWrap}>
                  <Ionicons name="chatbubble-ellipses" size={16} color={theme.color.brand} />
                </View>
                <Text style={styles.cardTime}>{relativeTime(item.updated_at)}</Text>
              </View>
              <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
              <View style={styles.cardFooter}>
                <Text style={styles.cardFooterText}>
                  {t("chats.stats", { msgs: item.message_count, files: item.file_count })}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={theme.color.textFaint} />
              </View>
            </Pressable>
          )}
        />
      )}

      <Modal
        visible={!!actionTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setActionTarget(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setActionTarget(null)}>
          <View style={styles.actionSheet}>
            <Text style={styles.actionTitle} numberOfLines={1}>
              {actionTarget?.title}
            </Text>
            <Pressable
              testID="action-archive"
              style={styles.actionRow}
              onPress={() => actionTarget && toggleArchive(actionTarget)}
            >
              <Ionicons name="archive-outline" size={18} color={theme.color.text} />
              <Text style={styles.actionText}>
                {actionTarget?.archived ? t("chats.unarchive") : t("chats.archive")}
              </Text>
            </Pressable>
            <Pressable
              testID="action-delete"
              style={styles.actionRow}
              onPress={() => {
                setConfirmDelete(actionTarget);
                setActionTarget(null);
              }}
            >
              <Ionicons name="trash-outline" size={18} color={theme.color.error} />
              <Text style={[styles.actionText, { color: theme.color.error }]}>
                {t("common.delete")}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <Modal
        visible={!!confirmDelete}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmDelete(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setConfirmDelete(null)}>
          <View style={styles.actionSheet}>
            <Text style={styles.confirmText}>{t("chats.deleteConfirm")}</Text>
            <View style={styles.confirmRow}>
              <Pressable
                testID="confirm-cancel"
                style={styles.confirmBtn}
                onPress={() => setConfirmDelete(null)}
              >
                <Text style={styles.actionText}>{t("common.cancel")}</Text>
              </Pressable>
              <Pressable
                testID="confirm-delete"
                style={[styles.confirmBtn, { backgroundColor: theme.color.error }]}
                onPress={() => confirmDelete && doDelete(confirmDelete)}
              >
                <Text style={[styles.actionText, { color: "#fff" }]}>{t("common.delete")}</Text>
              </Pressable>
            </View>
          </View>
        </Pressable>
      </Modal>

      {projects.length > 0 && <View style={[styles.fabWrap, { bottom: 76 + Math.max(insets.bottom, 10), pointerEvents: "box-none" }]}>
        <Pressable
          testID="new-chat-fab"
          onPress={() => startProject()}
          disabled={creating}
          style={({ pressed }) => [
            styles.fab,
            (pressed || creating) && { transform: [{ scale: 0.97 }], opacity: 0.9 },
          ]}
        >
          <BlurView tint="dark" intensity={90} style={StyleSheet.absoluteFill} />
          <View style={styles.fabInner}>
            {creating ? (
              <ActivityIndicator color={theme.color.text} size="small" />
            ) : (
              <Ionicons name="add" size={20} color={theme.color.text} />
            )}
            <Text style={styles.fabText}>{t("chats.new")}</Text>
          </View>
        </Pressable>
      </View>}
    </View>
  );
}

function EmptyState({
  onStart, creating,
}: { onStart: (seed?: string) => void; creating: boolean }) {
  return (
    <ScrollView
      contentContainerStyle={{
        padding: theme.space.xl,
        paddingBottom: 140,
        alignItems: "center",
      }}
    >
      <View style={styles.emptyGlyph}>
        <Ionicons name="sparkles" size={40} color={theme.color.brand} />
      </View>
      <Text style={styles.emptyTitle}>{t("chats.emptyTitle")}</Text>
      <Text style={styles.emptyBody}>{t("chats.emptyBody")}</Text>

      <Pressable
        testID="empty-start-button"
        disabled={creating}
        onPress={() => onStart()}
        style={({ pressed }) => [
          styles.primaryBtn,
          (creating || pressed) && { opacity: 0.85 },
        ]}
      >
        {creating ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.primaryBtnText}>{t("chats.new")}</Text>
        )}
      </Pressable>

      <Text style={styles.suggestTitle}>{t("chats.suggestionsTitle")}</Text>
      <View style={styles.suggestGrid}>
        {SUGGESTIONS.map((s) => (
          <Pressable
            key={s.key}
            testID={`suggest-${s.key}`}
            disabled={creating}
            onPress={() => onStart(t(`suggest.${s.key}`))}
            style={({ pressed }) => [
              styles.suggestChip,
              pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
            ]}
          >
            <Ionicons name={s.icon} size={16} color={theme.color.brand} />
            <Text style={styles.suggestText}>{t(`suggest.${s.key}`)}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.color.surface },
  errBox: {
    flexDirection: "row", alignItems: "center", gap: 8, margin: theme.space.lg, marginBottom: 0,
    padding: theme.space.md, borderRadius: theme.radius.md, backgroundColor: "#25100F",
  },
  errText: { color: theme.color.error, fontSize: theme.type.sm, flex: 1 },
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
  headerBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.borderStrong,
    backgroundColor: theme.color.surface2,
    maxWidth: 200,
  },
  pulse: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.color.success },
  headerBadgeText: {
    color: theme.color.textDim,
    fontSize: 10,
    fontWeight: "600",
    flexShrink: 1,
  },

  card: {
    backgroundColor: theme.color.surface2,
    borderRadius: theme.radius.lg,
    padding: theme.space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  cardTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: theme.space.md,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.brandSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTime: { color: theme.color.textFaint, fontSize: 11 },
  cardTitle: {
    color: theme.color.text,
    fontSize: theme.type.lg,
    fontWeight: "700",
    letterSpacing: -0.2,
    marginBottom: theme.space.sm,
    lineHeight: 22,
  },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 6,
  },
  cardFooterText: { color: theme.color.textDim, fontSize: 12 },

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
    textAlign: "center",
  },
  emptyBody: {
    color: theme.color.textDim,
    fontSize: theme.type.base,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: theme.space.xl,
    maxWidth: 320,
  },
  primaryBtn: {
    backgroundColor: theme.color.brand,
    paddingVertical: 14,
    paddingHorizontal: theme.space.xl,
    borderRadius: theme.radius.md,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 200,
    marginBottom: theme.space.xxl,
  },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: theme.type.lg },

  suggestTitle: {
    color: theme.color.textDim,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.5,
    marginBottom: theme.space.md,
    alignSelf: "flex-start",
  },
  suggestGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.space.sm,
    justifyContent: "center",
  },
  suggestChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
    maxWidth: 320,
  },
  suggestText: { color: theme.color.text, fontSize: 13, fontWeight: "500" },

  fabWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  fab: {
    borderRadius: theme.radius.pill,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.borderStrong,
  },
  fabInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 12,
    backgroundColor: "rgba(20,20,20,0.6)",
  },
  fabText: { color: theme.color.text, fontWeight: "600", fontSize: theme.type.base },

  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.sm,
    paddingHorizontal: theme.space.lg,
    paddingTop: theme.space.md,
  },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    color: theme.color.text,
    fontSize: theme.type.base,
  },
  archiveToggle: {
    width: 40,
    height: 40,
    borderRadius: theme.radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.color.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  archiveToggleActive: {
    backgroundColor: theme.color.brandSoft,
    borderColor: theme.color.brand,
  },
  noResults: { color: theme.color.textDim, fontSize: theme.type.base },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
    padding: theme.space.xl,
  },
  actionSheet: {
    width: "100%",
    maxWidth: 360,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.borderStrong,
    padding: theme.space.md,
    gap: 4,
  },
  actionTitle: {
    color: theme.color.textDim,
    fontSize: theme.type.sm,
    fontWeight: "600",
    paddingHorizontal: theme.space.sm,
    paddingVertical: theme.space.sm,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: theme.space.sm,
    paddingVertical: 12,
    borderRadius: theme.radius.md,
  },
  actionText: { color: theme.color.text, fontSize: theme.type.base, fontWeight: "600" },
  confirmText: {
    color: theme.color.text,
    fontSize: theme.type.base,
    padding: theme.space.sm,
    lineHeight: 22,
  },
  confirmRow: {
    flexDirection: "row",
    gap: theme.space.sm,
    marginTop: theme.space.sm,
  },
  confirmBtn: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 12,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface3,
  },
});
