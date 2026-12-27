import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Platform, Pressable, RefreshControl, SectionList, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, type Project } from "@/src/api";
import { relativeTime, t, useLocale } from "@/src/i18n";
import { theme } from "@/src/theme";
import { ConfirmSheet, EmberButton, ErrorBox, IconButton, Sheet, SheetRow, type IconName } from "@/src/ui";

const KIND: Record<string, IconName> = {
  site: "globe-outline", mobile: "phone-portrait-outline", code: "code-slash", chat: "chatbubble-outline",
};

function group(iso: string): string {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const days = (start.getTime() - new Date(iso).getTime()) / 86_400_000;
  return days <= 0 ? "today" : days <= 1 ? "yesterday" : days <= 6 ? "week" : "older";
}

export default function ChatsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [locale] = useLocale();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [archived, setArchived] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [target, setTarget] = useState<Project | null>(null);
  const [doomed, setDoomed] = useState<Project | null>(null);

  const load = useCallback(async () => {
    try {
      setProjects(await api.listProjects({ q: query.trim() || undefined, archived }));
      setErr(null);
    } catch (e: any) {
      setErr(e?.message ?? t("errors.loadFailed"));
    } finally {
      setRefreshing(false);
    }
  }, [query, archived]);

  // Ekrana her dönüşte ve arama değiştiğinde (yazarken kısa bekleyerek) yenilenir.
  useFocusEffect(useCallback(() => {
    const timer = setTimeout(load, query ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, query]));
  useEffect(() => setProjects(null), [archived]);

  const sections = useMemo(() => {
    void locale;
    const by: Record<string, Project[]> = {};
    for (const p of projects ?? []) (by[group(p.updated_at)] ??= []).push(p);
    return ["today", "yesterday", "week", "older"].filter((k) => by[k]).map((k) => ({ title: t(`group.${k}`), data: by[k] }));
  }, [projects, locale]);

  const act = async (work: Promise<unknown>) => {
    try {
      await work;
      await load();
    } catch (e: any) {
      setErr(e?.message ?? t("errors.generic"));
    }
  };

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <Text style={s.title}>{archived ? t("chats.archivedTitle") : t("chats.title")}</Text>
        <EmberButton testID="new-chat" icon="add" label={t("chats.new")} style={s.new} onPress={() => router.navigate({ pathname: "/(tabs)", params: { yaz: String(Date.now()) } })} />
      </View>
      <View style={s.search}>
        <Ionicons name="search" size={19} color={theme.color.textFaint} />
        <TextInput
          testID="chats-search" value={query} onChangeText={setQuery} placeholder={t("chats.search")} accessibilityLabel={t("chats.search")}
          placeholderTextColor={theme.color.textFaint} style={[s.input, Platform.OS === "web" && ({ outlineStyle: "none" } as any)]} returnKeyType="search"
        />
        {query ? (
          <IconButton icon="close" label={t("common.delete")} onPress={() => setQuery("")} />
        ) : (
          <IconButton
            testID="chats-archive-toggle" icon={archived ? "archive" : "archive-outline"} color={archived ? theme.color.brand : theme.color.textDim}
            label={archived ? t("chats.hideArchive") : t("chats.showArchive")} onPress={() => setArchived(!archived)}
          />
        )}
      </View>

      {err && <ErrorBox text={err} onRetry={load} testID="list-error" style={{ marginHorizontal: theme.space.page, marginTop: 12 }} />}
      {!projects ? (
        !err && <View style={s.center}><ActivityIndicator color={theme.color.brand} /></View>
      ) : (
        <SectionList
          sections={sections} keyExtractor={(p) => p.id} stickySectionHeadersEnabled={false} keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 24, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={theme.color.brand} colors={[theme.color.brand]} progressBackgroundColor={theme.color.surface3} />}
          ListEmptyComponent={err ? null : <View style={s.center}><Text style={s.empty}>{query.trim() ? t("chats.noResults") : archived ? t("chats.noArchived") : t("chats.empty")}</Text></View>}
          renderSectionHeader={({ section }) => <Text style={s.group}>{section.title}</Text>}
          renderItem={({ item }) => (
            <Pressable
              testID={`project-card-${item.id}`} accessibilityRole="button" onPress={() => router.push(`/project/${item.id}`)} onLongPress={() => setTarget(item)}
              style={({ pressed }) => [s.row, pressed && { backgroundColor: theme.color.surface2 }]}
            >
              <View style={s.kind}>
                <Ionicons name={KIND[item.kind ?? "chat"]} size={22} color={item.kind === "site" ? theme.color.brand : theme.color.textDim} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={s.line}>
                  <Text style={s.name} numberOfLines={1}>{item.title}</Text>
                  <Text style={s.time}>{relativeTime(item.updated_at)}</Text>
                </View>
                <Text style={s.note} numberOfLines={1}>{t(item.file_count ? "chats.stats" : "chats.msgs", { msgs: item.message_count, files: item.file_count })}</Text>
              </View>
              <IconButton icon="ellipsis-vertical" color={theme.color.textFaint} label={t("chats.options")} testID={`options-${item.id}`} onPress={() => setTarget(item)} />
            </Pressable>
          )}
        />
      )}

      <Sheet open={!!target} onClose={() => setTarget(null)} title={target?.title}>
        <SheetRow
          testID="action-archive" icon="archive-outline" label={target?.archived ? t("chats.unarchive") : t("chats.archive")}
          onPress={() => { if (target) void act(api.updateProject(target.id, { archived: !target.archived })); setTarget(null); }}
        />
        <SheetRow testID="action-delete" icon="trash-outline" label={t("common.delete")} danger onPress={() => { setDoomed(target); setTarget(null); }} />
      </Sheet>
      <ConfirmSheet
        open={!!doomed} onClose={() => setDoomed(null)} text={t("chats.deleteConfirm", { title: doomed?.title ?? "" })}
        onConfirm={() => { if (doomed) void act(api.deleteProject(doomed.id)); setDoomed(null); }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.color.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: theme.space.page, paddingTop: 14, paddingBottom: 14 },
  title: { color: theme.color.text, fontFamily: theme.font.title, fontSize: 32, letterSpacing: -0.4 },
  new: { height: 44, paddingLeft: 13, paddingRight: 17, borderRadius: 13, gap: 5 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, height: 52, marginHorizontal: theme.space.page, paddingLeft: 16, paddingRight: 4, borderRadius: 15, backgroundColor: theme.color.surface2 },
  input: { flex: 1, height: 52, color: theme.color.text, fontFamily: theme.font.body, fontSize: 16 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 40 },
  empty: { color: theme.color.textDim, fontFamily: theme.font.body, fontSize: 16, lineHeight: 24, textAlign: "center", maxWidth: 300 },
  group: { color: theme.color.textDim, fontFamily: theme.font.strong, fontSize: 14, paddingHorizontal: theme.space.page, paddingTop: 24, paddingBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 74, paddingLeft: theme.space.page, paddingRight: 8 },
  kind: { width: 46, height: 46, borderRadius: 14, backgroundColor: theme.color.surface3, alignItems: "center", justifyContent: "center" },
  line: { flexDirection: "row", alignItems: "baseline", gap: 10 },
  name: { flex: 1, color: theme.color.text, fontFamily: theme.font.strong, fontSize: 16 },
  time: { color: theme.color.textFaint, fontFamily: theme.font.body, fontSize: 13 },
  note: { color: theme.color.textDim, fontFamily: theme.font.body, fontSize: 14, marginTop: 2 },
});
