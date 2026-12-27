import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, siteImages, type Asset, type FileEntry } from "@/src/api";
import { emptyDraft } from "@/src/Composer";
import { handoff } from "@/src/handoff";
import { t, useLocale } from "@/src/i18n";
import { buildPage, canOpen, needsBuild, pageFor, pagesOf, type FrameMessage } from "@/src/preview";
import { SiteFrame } from "@/src/SiteFrame";
import { theme } from "@/src/theme";
import { ErrorBox, IconButton, Sheet, SheetRow } from "@/src/ui";
import { downloadZip, shareZip } from "@/src/zip";

export default function PreviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  useLocale();
  const [files, setFiles] = useState<FileEntry[] | null>(null);
  const [images, setImages] = useState<Asset[]>([]);
  const [page, setPage] = useState<string | null>(null);
  const [desktop, setDesktop] = useState(false);
  const [run, setRun] = useState(0);
  const [sheet, setSheet] = useState<"pages" | "zip" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [broken, setBroken] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, pictures] = await Promise.all([api.listFiles(id), api.listAssets(id)]);
      setImages(pictures);
      setFiles(list);
      setPage((p) => (p && list.some((f) => f.path === p) ? p : (pagesOf(list)[0] ?? null)));
      setErr(null);
      setBroken(null);
      setRun((n) => n + 1);
    } catch (e: any) {
      setErr(e?.message ?? t("errors.loadFailed"));
    }
  }, [id]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const pages = useMemo(() => pagesOf(files ?? []), [files]);
  const blocked = files && (!page ? t("preview.none") : needsBuild(files, page) ? t("preview.build") : null);
  const html = useMemo(() => (files && page ? buildPage(files, page, desktop, siteImages(images)) : ""), [files, page, desktop, images]);

  const show = (p: string) => {
    setBroken(null);
    setErr(null);
    setPage(p);
  };

  const onMessage = useCallback((m: FrameMessage) => {
    if (m.k === "err") setBroken((old) => old ?? m.v);
    else if (m.k === "open") {
      const url = m.v.startsWith("//") ? `https:${m.v}` : m.v;
      if (canOpen(url)) Linking.openURL(url).catch(() => setErr(t("errors.generic")));
    } else if (files && page) {
      const next = pageFor(files, page, m.v);
      if (next) show(next);
      else setErr(t("preview.missing", { page: m.v }));
    }
  }, [files, page]);

  const zip = async (work: (id: string) => Promise<void>) => {
    setSheet(null);
    try {
      await work(id);
    } catch (e: any) {
      setErr(e?.message ?? t("errors.generic"));
    }
  };

  const fix = () => {
    handoff.put({ projectId: id, draft: { ...emptyDraft, text: t("preview.fixText", { text: broken ?? "" }) }, send: false });
    router.dismissTo(`/project/${id}`);
  };

  return (
    <View style={[s.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={s.header}>
        <IconButton icon="close" color={theme.color.text} label={t("common.close")} testID="preview-close" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} />
        <Pressable testID="preview-pages" accessibilityRole="button" disabled={pages.length < 2} onPress={() => setSheet("pages")} style={s.page}>
          <Text style={s.pageText} numberOfLines={1}>{page ?? t("preview.open")}</Text>
          {pages.length > 1 && <Ionicons name="chevron-down" size={16} color={theme.color.textDim} />}
        </Pressable>
        {!blocked && !!files && (
          <>
            <IconButton icon={desktop ? "phone-portrait-outline" : "desktop-outline"} label={desktop ? t("preview.phone") : t("preview.desktop")} testID="preview-size" onPress={() => { setDesktop(!desktop); setBroken(null); }} />
            <IconButton icon="refresh" label={t("preview.reload")} testID="preview-reload" onPress={load} />
          </>
        )}
        {!!files?.length && <IconButton icon="share-outline" label={t("zip.share")} testID="preview-zip" onPress={() => setSheet("zip")} />}
      </View>

      {broken && <ErrorBox text={t("preview.error", { text: broken })} onRetry={fix} action={t("preview.fix")} testID="preview-broken" style={s.notice} />}
      {err && <ErrorBox text={err} onRetry={files ? undefined : load} testID="preview-error" style={s.notice} />}

      {blocked ? (
        <View style={s.center}><Text style={s.empty}>{blocked}</Text></View>
      ) : files ? (
        <SiteFrame key={`${run}-${page}-${desktop}`} html={html} onMessage={onMessage} />
      ) : (
        !err && <View style={s.center}><ActivityIndicator color={theme.color.brand} /></View>
      )}

      <Sheet open={sheet === "pages"} onClose={() => setSheet(null)} title={t("preview.pages")}>
        {pages.map((p) => <SheetRow key={p} label={p} selected={p === page} onPress={() => { show(p); setSheet(null); }} />)}
      </Sheet>
      <Sheet open={sheet === "zip"} onClose={() => setSheet(null)}>
        <SheetRow testID="zip-download" icon="download-outline" label={t("zip.download")} onPress={() => zip(downloadZip)} />
        <SheetRow testID="zip-share" icon="share-social-outline" label={t("zip.share")} onPress={() => zip(shareZip)} />
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.color.surface },
  header: { flexDirection: "row", alignItems: "center", height: 58, paddingHorizontal: 6 },
  page: { flex: 1, flexDirection: "row", alignItems: "center", gap: 5, height: 44, paddingHorizontal: 4 },
  pageText: { color: theme.color.text, fontFamily: theme.font.strong, fontSize: 16, flexShrink: 1 },
  notice: { marginHorizontal: 12, marginBottom: 10 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 36 },
  empty: { color: theme.color.textDim, fontFamily: theme.font.body, fontSize: 16, lineHeight: 25, textAlign: "center", maxWidth: 330 },
});
