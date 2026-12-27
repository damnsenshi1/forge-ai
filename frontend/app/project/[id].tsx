import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator, Image, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, type TextInput,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";

import { api, ApiError, type FileEntry, type JobStatus, type Message, type ModelInfo, type Project } from "@/src/api";
import { Composer, emptyDraft, hasContent, type Draft } from "@/src/Composer";
import { handoff } from "@/src/handoff";
import { t, useLocale } from "@/src/i18n";
import { Mark } from "@/src/Mark";
import { Markdown } from "@/src/Markdown";
import { canPreview, SiteThumb } from "@/src/SiteThumb";
import { theme } from "@/src/theme";
import { ConfirmSheet, ErrorBox, IconButton, Sheet, SheetRow } from "@/src/ui";
import { downloadZip, shareZip } from "@/src/zip";

const lineCount = (s: string) => s.split(/\r?\n/).length;

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  // Klavye kapanınca altta boşluk kalmasın: kaydırma yalnız klavye açıkken etkin.
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const subs = [
      Keyboard.addListener("keyboardDidShow", () => setKeyboard(true)),
      Keyboard.addListener("keyboardDidHide", () => setKeyboard(false)),
    ];
    return () => subs.forEach((x) => x.remove());
  }, []);
  const router = useRouter();
  useLocale();

  const [messages, setMessages] = useState<Message[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [files, setFiles] = useState<Record<string, FileEntry>>({});
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [sheet, setSheet] = useState<"model" | "files" | "menu" | "delete" | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [job, setJob] = useState<JobStatus | null>(null);
  const alive = useRef(true);
  const following = useRef(false);
  const [err, setErr] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const inputRef = useRef<TextInput>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [p, msgs, fs] = await Promise.all([
        api.getProject(id),
        api.listMessages(id),
        api.listFiles(id),
      ]);
      setProject(p);
      setMessages(msgs);
      const map: Record<string, FileEntry> = {};
      for (const f of fs) map[f.id] = f;
      setFiles(map);
    } catch (e: any) {
      setErr(e?.message ?? t("errors.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  /** İşi bitene kadar izler; kısa internet kesintilerinde vazgeçmez. */
  const follow = useCallback(async (jobId: string) => {
    if (following.current) return;
    following.current = true;
    setSending(true);
    let misses = 0;
    try {
      while (alive.current) {
        let j: JobStatus;
        try {
          j = await api.getJob(jobId);
          misses = 0;
        } catch (e) {
          if (e instanceof ApiError && e.status === 404) throw new Error(t("errors.jobLost"));
          if (e instanceof ApiError && e.status === 401) return;
          if (++misses > 8) throw e;
          await new Promise((r) => setTimeout(r, 2500));
          continue;
        }
        setJob(j);
        if (j.status === "error") throw new Error(j.error ?? t("errors.sendFailed"));
        if (j.status === "done") {
          await load();
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          return;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
    } catch (e: any) {
      setErr(e?.message ?? t("errors.sendFailed"));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally {
      following.current = false;
      setSending(false);
      setJob(null);
    }
  }, [load]);

  // Ekran kapanıp açıldıysa süren cevaba yeniden bağlan.
  useEffect(() => {
    if (!id) return;
    api.activeJob(id).then((r) => { if (r.job_id) void follow(r.job_id); }).catch(() => {});
  }, [id, follow]);

  useEffect(() => {
    api.listModels().then((r) => setModels(r.models)).catch(() => {});
  }, []);

  const setModel = async (key: string) => {
    if (!id) return;
    setSheet(null);
    try {
      setProject(await api.updateProject(id, { model: key }));
      Haptics.selectionAsync().catch(() => {});
    } catch (e: any) {
      setErr(e?.message ?? t("errors.generic"));
    }
  };

  const send = async (d: Draft) => {
    if (!id || sending || !hasContent(d)) return;
    setSending(true);
    setErr(null);
    setDraft(emptyDraft);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

    // Mesaj sunucuyu beklemeden ekranda görünür.
    const shown: Message = {
      id: `local-${Date.now()}`,
      project_id: id,
      role: "user",
      content: d.text.trim() || t(d.image ? "chat.attachedImage" : "chat.attachedFile"),
      file_ids: [],
      image_base64: d.image ? `data:${d.image.mime};base64,${d.image.b64}` : null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, shown]);

    try {
      const { job_id, user_message } = await api.sendMessage(id, shown.content, shown.image_base64, d.files);
      setMessages((prev) => [...prev.filter((m) => m.id !== shown.id), user_message]);
      await follow(job_id);
    } catch (e: any) {
      // Gönderilemeyen mesaj kaybolmasın: kutuya geri konur.
      setErr(e?.message ?? t("errors.sendFailed"));
      setMessages((prev) => prev.filter((m) => m.id !== shown.id));
      setDraft(d);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally {
      setSending(false);
    }
  };

  // Ana sayfadan ya da önizlemeden gelen istek.
  useFocusEffect(useCallback(() => {
    if (loading || !id) return;
    const h = handoff.take(id);
    if (!h) return;
    if (h.send) void send(h.draft);
    else {
      setDraft(h.draft);
      setTimeout(() => inputRef.current?.focus(), 300);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, loading]));

  const attempt = async (work: () => Promise<unknown>) => {
    setSheet(null);
    setErr(null);
    try {
      await work();
    } catch (e: any) {
      setErr(e?.message ?? t("errors.generic"));
    }
  };

  const all = useMemo(() => Object.values(files).sort((a, b) => a.path.localeCompare(b.path)), [files]);
  const site = useMemo(() => canPreview(all), [all]);
  // Canlı pencere yalnız dosya yazan son cevapta durur.
  const lastWithFiles = messages.findLast((m) => m.role === "assistant" && m.file_ids?.some((f) => files[f]))?.id;
  const openPreview = () => router.push(`/preview/${id}`);

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <IconButton icon="arrow-back" color={theme.color.text} label={t("common.back")} testID="chat-back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} />
        <Pressable testID="chat-model" accessibilityRole="button" onPress={() => setSheet("model")} style={s.heading}>
          <Text style={s.title} numberOfLines={1} testID="chat-title">{project?.title ?? ""}</Text>
          <View style={s.model}>
            <Text style={s.modelText} numberOfLines={1}>{models.find((m) => m.key === project?.model)?.label ?? t("chat.model")}</Text>
            <Ionicons name="chevron-down" size={13} color={theme.color.textDim} />
          </View>
        </Pressable>
        {site && (
          <Pressable testID="chat-preview" accessibilityRole="button" onPress={openPreview} hitSlop={4} style={({ pressed }) => [s.preview, pressed && { backgroundColor: theme.color.brandSoft }]}>
            <Ionicons name="play" size={13} color={theme.color.brand} />
            <Text style={s.previewText}>{t("preview.open")}</Text>
          </Pressable>
        )}
        <IconButton icon="ellipsis-vertical" label={t("chats.options")} testID="chat-menu" onPress={() => setSheet("menu")} />
      </View>

      <Sheet open={sheet === "menu"} onClose={() => setSheet(null)} title={project?.title}>
        <SheetRow testID="chat-files" icon="folder-open-outline" label={t("chat.filesTitle")} note={all.length ? undefined : t("chat.noFiles")} disabled={!all.length} onPress={() => setSheet("files")} />
        <SheetRow testID="zip-download" icon="download-outline" label={t("zip.download")} disabled={!all.length} onPress={() => attempt(() => downloadZip(id))} />
        <SheetRow testID="zip-share" icon="share-social-outline" label={t("zip.share")} disabled={!all.length} onPress={() => attempt(() => shareZip(id))} />
        <SheetRow testID="chat-delete" icon="trash-outline" label={t("common.delete")} danger onPress={() => setSheet("delete")} />
      </Sheet>
      <Sheet open={sheet === "model"} onClose={() => setSheet(null)} title={t("chat.modelTitle")}>
        {models.map((m) => (
          <SheetRow key={m.key} testID={`model-${m.key}`} label={m.label} note={m.provider} selected={project?.model === m.key} onPress={() => setModel(m.key)} />
        ))}
      </Sheet>
      <Sheet open={sheet === "files"} onClose={() => setSheet(null)} title={t("chat.filesTitle")}>
        {all.map((f) => (
          <SheetRow
            key={f.id} testID={`drawer-file-${f.id}`} icon="document-text-outline" label={f.path} note={t("file.lines", { n: lineCount(f.content) })}
            onPress={() => { setSheet(null); router.push(`/file/${f.id}`); }}
          />
        ))}
      </Sheet>
      <ConfirmSheet
        open={sheet === "delete"} onClose={() => setSheet(null)} text={t("chats.deleteConfirm", { title: project?.title ?? "" })}
        onConfirm={() => attempt(async () => { await api.deleteProject(id); router.back(); })}
      />

      <KeyboardAvoidingView enabled={keyboard} behavior={Platform.OS === "web" ? undefined : "padding"} style={{ flex: 1 }}>
        {loading ? (
          <View style={s.center}><ActivityIndicator color={theme.color.brand} /></View>
        ) : (
          <ScrollView
            ref={scrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={s.list}
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
          >
            {messages.length === 0 && !sending && (
              <View style={s.intro}>
                <Mark size={34} />
                <Text style={s.introTitle}>{t("chat.startTitle")}</Text>
                <Text style={s.introText}>{t("chat.startPrompt")}</Text>
              </View>
            )}

            {messages.map((m) => m.role === "user" ? (
              <UserBubble key={m.id} message={m} />
            ) : (
              <Reply key={m.id} text={m.content}>
                <FileCard
                  files={(m.file_ids ?? []).map((f) => files[f]).filter(Boolean)}
                  site={site && m.id === lastWithFiles ? all : null}
                  last={m.id === lastWithFiles}
                  onOpen={(f) => router.push(`/file/${f}`)} onAll={() => setSheet("files")} onPreview={openPreview} onZip={() => attempt(() => downloadZip(id))}
                />
              </Reply>
            ))}

            {sending && <Thinking job={job} />}
            {err && <ErrorBox text={err} testID="chat-error" />}
          </ScrollView>
        )}

        <View style={{ paddingHorizontal: 12, paddingTop: 6, paddingBottom: keyboard ? 10 : Math.max(insets.bottom, 8) + 4 }}>
          <Composer
            value={draft} onChange={setDraft} onSubmit={() => send(draft)} onError={setErr} locked={sending || loading}
            placeholder={t("chat.placeholder")} inputRef={inputRef}
          />
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

function UserBubble({ message: m }: { message: Message }) {
  const image = m.image_base64;
  return (
    <View style={s.user}>
      {!!image && (
        <Image testID="bubble-image" source={{ uri: image.startsWith("data:") ? image : `data:image/jpeg;base64,${image}` }} style={s.userImage} resizeMode="cover" />
      )}
      <Text selectable style={s.userText}>{m.content}</Text>
    </View>
  );
}

function Reply({ text, children }: { text: string; children?: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await Clipboard.setStringAsync(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <View style={{ gap: 8 }}>
      <View style={s.author}>
        <Mark size={20} />
        <Text style={s.authorText}>Forge</Text>
        <IconButton icon={copied ? "checkmark" : "copy-outline"} color={copied ? theme.color.success : theme.color.textFaint} label={t("file.copy")} onPress={copy} />
      </View>
      <Markdown text={text} />
      {children}
    </View>
  );
}

/** Cevap yazılırken: gelen yazı ve ne yapıldığı. */
function Thinking({ job }: { job: JobStatus | null }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  const doing = job?.phase === "validating" ? t("chat.validating")
    : job?.writing.length ? t("chat.writing", { file: job.writing[job.writing.length - 1] })
      : t("chat.thinking");
  return (
    <View style={{ gap: 12 }}>
      {!!job?.partial && <View testID="partial-reply"><Markdown text={job.partial} /></View>}
      <View style={s.author} testID="thinking-indicator" accessibilityLiveRegion="polite">
        <Mark size={20} busy />
        <Text style={s.thinking} numberOfLines={1}>{doing}</Text>
        {seconds > 4 && <Text style={s.seconds}>{t("chat.seconds", { n: seconds })}</Text>}
      </View>
    </View>
  );
}

function FileCard({
  files, site, last, onOpen, onAll, onPreview, onZip,
}: {
  files: FileEntry[]; site: FileEntry[] | null; last: boolean;
  onOpen: (id: string) => void; onAll: () => void; onPreview: () => void; onZip: () => void;
}) {
  if (!files.length) return null;
  const shown = files.slice(0, files.length > 5 ? 4 : 5);
  return (
    <View style={s.card}>
      {site && (
        <Pressable onPress={onPreview} accessibilityRole="button" accessibilityLabel={t("preview.open")} testID="card-thumb">
          <SiteThumb files={site} height={170} />
        </Pressable>
      )}
      {shown.map((f, i) => (
        <Pressable
          key={f.id} testID={`file-chip-${f.id}`} accessibilityRole="button" onPress={() => onOpen(f.id)}
          style={({ pressed }) => [s.file, i > 0 && s.line, pressed && { backgroundColor: theme.color.surface3 }]}
        >
          <Ionicons name="document-text-outline" size={21} color={theme.color.textDim} />
          <Text style={s.filePath} numberOfLines={1}>{f.path}</Text>
          <Text style={s.fileNote}>{t("file.lines", { n: lineCount(f.content) })}</Text>
          <Ionicons name="chevron-forward" size={17} color={theme.color.textFaint} />
        </Pressable>
      ))}
      {files.length > shown.length && (
        <Pressable onPress={onAll} accessibilityRole="button" style={[s.file, s.line]}>
          <Text style={[s.filePath, { color: theme.color.textDim }]}>{t("chat.moreFiles", { n: files.length - shown.length })}</Text>
        </Pressable>
      )}
      {last && (
        <View style={[s.actions, s.line]}>
          {site && (
            <Pressable testID="card-preview" accessibilityRole="button" onPress={onPreview} style={({ pressed }) => [s.actionBtn, s.split, pressed && { backgroundColor: theme.color.surface3 }]}>
              <Ionicons name="play" size={16} color={theme.color.brand} />
              <Text style={s.actionText}>{t("preview.open")}</Text>
            </Pressable>
          )}
          <Pressable testID="card-zip" accessibilityRole="button" onPress={onZip} style={({ pressed }) => [s.actionBtn, pressed && { backgroundColor: theme.color.surface3 }]}>
            <Ionicons name="download-outline" size={19} color={theme.color.textDim} />
            <Text style={s.actionText}>{t("zip.download")}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.color.surface },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", height: 62, paddingHorizontal: 6, gap: 2, borderBottomWidth: 1, borderBottomColor: theme.color.divider },
  heading: { flex: 1, minHeight: 48, justifyContent: "center", paddingRight: 8 },
  title: { color: theme.color.text, fontFamily: theme.font.title, fontSize: 17 },
  model: { flexDirection: "row", alignItems: "center", gap: 4 },
  modelText: { color: theme.color.textDim, fontFamily: theme.font.body, fontSize: 13.5 },
  preview: { flexDirection: "row", alignItems: "center", gap: 6, height: 38, paddingHorizontal: 14, borderRadius: theme.radius.pill, borderWidth: 1.5, borderColor: theme.color.brand },
  previewText: { color: theme.color.text, fontFamily: theme.font.strong, fontSize: 14 },
  list: { padding: theme.space.page, paddingTop: 18, gap: 22, flexGrow: 1 },
  intro: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 20 },
  introTitle: { color: theme.color.text, fontFamily: theme.font.title, fontSize: 21, marginTop: 8 },
  introText: { color: theme.color.textDim, fontFamily: theme.font.body, fontSize: 16, lineHeight: 24, textAlign: "center", maxWidth: 310 },
  user: { alignSelf: "flex-end", maxWidth: "86%", backgroundColor: theme.color.surface3, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  userImage: { width: 220, height: 160, borderRadius: theme.radius.md, maxWidth: "100%" },
  userText: { color: theme.color.text, fontFamily: theme.font.body, fontSize: 16, lineHeight: 24 },
  author: { flexDirection: "row", alignItems: "center", gap: 9, minHeight: 28 },
  authorText: { flex: 1, color: theme.color.text, fontFamily: theme.font.strong, fontSize: 15 },
  thinking: { color: theme.color.textDim, fontFamily: theme.font.medium, fontSize: 15, flexShrink: 1 },
  seconds: { color: theme.color.textFaint, fontFamily: theme.font.body, fontSize: 14 },
  card: { backgroundColor: theme.color.surface2, borderRadius: theme.radius.lg, overflow: "hidden", marginTop: 8 },
  file: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 16 },
  filePath: { flex: 1, color: theme.color.text, fontFamily: theme.font.medium, fontSize: 15 },
  fileNote: { color: theme.color.textFaint, fontFamily: theme.font.body, fontSize: 13.5 },
  line: { borderTopWidth: 1, borderTopColor: theme.color.border },
  actions: { flexDirection: "row" },
  actionBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 54 },
  split: { borderRightWidth: 1, borderRightColor: theme.color.border },
  actionText: { color: theme.color.text, fontFamily: theme.font.strong, fontSize: 15 },
});
