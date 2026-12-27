import { useCallback, useEffect, useRef, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type TextInput } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, type Asset, type FileEntry, type Project } from "@/src/api";
import { Composer, emptyDraft, hasContent, type Draft } from "@/src/Composer";
import { handoff } from "@/src/handoff";
import { relativeTime, t, useLocale } from "@/src/i18n";
import { getModel } from "@/src/prefs";
import { canPreview, SiteThumb } from "@/src/SiteThumb";
import { theme } from "@/src/theme";
import { ErrorBox } from "@/src/ui";
import { UpdateCard } from "@/src/update";

const IDEAS = ["firm", "picture", "booking", "prices", "menu", "calc"];

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { yaz } = useLocalSearchParams<{ yaz?: string }>();
  useLocale();
  const input = useRef<TextInput>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [last, setLast] = useState<{ project: Project; files: FileEntry[]; images: Asset[] } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const project = (await api.listProjects({ archived: false })).find((p) => p.message_count > 0);
      const [files, images] = project?.file_count ? await Promise.all([api.listFiles(project.id), api.listAssets(project.id)]) : [[], []];
      // Aynı proje değişmediyse pencere yeniden yüklenmesin.
      setLast((old) => {
        if (!project) return null;
        const same = old?.project.id === project.id && old.images.length === images.length && old.files.map((f) => f.id + f.created_at + f.content.length).join() === files.map((f) => f.id + f.created_at + f.content.length).join();
        return { project, files: same ? old.files : files, images: same ? old.images : images };
      });
      setLoadErr(null);
    } catch (e: any) {
      setLoadErr(e?.message ?? t("errors.loadFailed"));
    } finally {
      setRefreshing(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  // Sohbetler ekranındaki "Yeni" düğmesi buraya getirir.
  useEffect(() => {
    if (!yaz) return;
    const timer = setTimeout(() => input.current?.focus(), 250);
    return () => clearTimeout(timer);
  }, [yaz]);

  const start = async () => {
    if (busy || !hasContent(draft)) return;
    setBusy(true);
    setErr(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const p = await api.createProject(draft.text.trim().slice(0, 60) || undefined, await getModel());
      handoff.put({ projectId: p.id, draft, send: true });
      setDraft(emptyDraft);
      router.push(`/project/${p.id}`);
    } catch (e: any) {
      setErr(e?.message ?? t("errors.generic"));
    } finally {
      setBusy(false);
    }
  };

  const idea = (key: string) => {
    Haptics.selectionAsync().catch(() => {});
    setDraft((d) => ({ ...d, text: t(`home.${key}.text`) }));
    input.current?.focus();
  };

  const shown = last && canPreview(last.files);

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: 28, paddingHorizontal: theme.space.page }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={theme.color.brand} colors={[theme.color.brand]} progressBackgroundColor={theme.color.surface3} />}
      >
        <Image source={require("../../assets/images/logo.png")} style={s.logo} resizeMode="contain" accessibilityLabel="Forge AI" />
        <Text style={s.title}>{t("home.title")}</Text>
        <UpdateCard />

        <Composer
          value={draft} onChange={setDraft} onSubmit={start} onError={setErr} busy={busy} tall inputRef={input}
          placeholder={t("home.placeholder")} action={t("home.start")}
        />
        {err && <ErrorBox text={err} testID="home-error" style={{ marginTop: 12 }} />}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.ideas} contentContainerStyle={s.ideasIn} keyboardShouldPersistTaps="handled">
          {IDEAS.map((k) => (
            <Pressable key={k} testID={`idea-${k}`} accessibilityRole="button" onPress={() => idea(k)} style={({ pressed }) => [s.chip, pressed && { backgroundColor: theme.color.surface4 }]}>
              <Text style={s.chipText}>{t(`home.${k}`)}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {loadErr && !last && <ErrorBox text={loadErr} onRetry={load} testID="load-error" style={{ marginTop: 28 }} />}
        {last && (
          <>
            <Text style={s.section}>{t("home.continue")}</Text>
            <View style={s.card}>
              <Pressable testID="last-project" accessibilityRole="button" accessibilityLabel={last.project.title} onPress={() => router.push(`/project/${last.project.id}`)} style={({ pressed }) => pressed && { opacity: 0.85 }}>
                {shown && <SiteThumb files={last.files} images={last.images} height={210} />}
                <View style={s.cardRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle} numberOfLines={1}>{last.project.title}</Text>
                    <Text style={s.cardNote}>{relativeTime(last.project.updated_at)}</Text>
                  </View>
                  {shown && (
                    <Pressable testID="last-preview" accessibilityRole="button" onPress={() => router.push(`/preview/${last.project.id}`)} style={({ pressed }) => [s.preview, pressed && { backgroundColor: theme.color.surface3 }]}>
                      <Text style={s.chipText}>{t("preview.open")}</Text>
                    </Pressable>
                  )}
                </View>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.color.surface },
  logo: { width: 113, height: 32 },
  title: { color: theme.color.text, fontFamily: theme.font.title, fontSize: 32, lineHeight: 39, letterSpacing: -0.4, marginTop: 30, marginBottom: 18 },
  ideas: { marginHorizontal: -theme.space.page, marginTop: 14, flexGrow: 0 },
  ideasIn: { paddingHorizontal: theme.space.page, gap: 8 },
  chip: { backgroundColor: theme.color.surface2, borderRadius: theme.radius.pill, height: 42, paddingHorizontal: 16, justifyContent: "center" },
  chipText: { color: theme.color.text, fontFamily: theme.font.medium, fontSize: 14 },
  section: { color: theme.color.text, fontFamily: theme.font.title, fontSize: 19, marginTop: 32, marginBottom: 12 },
  card: { backgroundColor: theme.color.surface2, borderRadius: theme.radius.lg, overflow: "hidden" },
  cardRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, paddingLeft: 16, paddingRight: 13 },
  cardTitle: { color: theme.color.text, fontFamily: theme.font.strong, fontSize: 16 },
  cardNote: { color: theme.color.textDim, fontFamily: theme.font.body, fontSize: 14, marginTop: 1 },
  preview: { backgroundColor: theme.color.surface4, borderRadius: theme.radius.pill, height: 40, paddingHorizontal: 16, justifyContent: "center" },
});
