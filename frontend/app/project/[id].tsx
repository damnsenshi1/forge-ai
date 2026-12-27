import { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Image,
  Modal,
  FlatList,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";

import { theme } from "@/src/theme";
import {
  api,
  type Message,
  type FileEntry,
  type Project,
  type ModelInfo,
  type TextAttachment,
  type JobStatus,
  ApiError,
} from "@/src/api";
import { t, useLocale } from "@/src/i18n";

const LANG_TINT: Record<string, string> = {
  python: "#4EAAE0",
  javascript: "#F0DB4F",
  typescript: "#3178C6",
  tsx: "#3178C6",
  jsx: "#61DAFB",
  html: "#E44D26",
  css: "#264DE4",
  json: "#8E8E93",
  yaml: "#8E8E93",
  sql: "#00758F",
  dockerfile: "#0DB7ED",
  bash: "#3E474A",
  markdown: "#8E8E93",
  go: "#00ADD8",
  rust: "#DEA584",
  swift: "#F05138",
  kotlin: "#7F52FF",
  dart: "#00B4AB",
};

const tint = (lang: string) => LANG_TINT[lang] ?? theme.color.brand;

export default function ChatScreen() {
  const { id, seed } = useLocalSearchParams<{ id: string; seed?: string }>();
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
  const [input, setInput] = useState("");
  const [pendingImage, setPendingImage] = useState<{ b64: string; mime: string } | null>(null);
  const [pendingFiles, setPendingFiles] = useState<TextAttachment[]>([]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const alive = useRef(true);
  const following = useRef(false);
  const [err, setErr] = useState<string | null>(null);
  const seedFiredRef = useRef(false);
  const scrollRef = useRef<ScrollView>(null);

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
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 100);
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
    setModelPickerOpen(false);
    try {
      setProject(await api.updateProject(id, { model: key }));
      Haptics.selectionAsync().catch(() => {});
    } catch (e) {
      console.warn(e);
    }
  };

  // Fire seed message once on first render if provided from the chats list.
  useEffect(() => {
    if (seedFiredRef.current) return;
    if (!id || !seed || loading) return;
    if (messages.length > 0) {
      seedFiredRef.current = true;
      return;
    }
    seedFiredRef.current = true;
    void send(seed as string);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, seed, loading, messages.length]);

  const send = async (raw?: string) => {
    if (!id) return;
    const content = (raw ?? input).trim();
    if ((!content && !pendingImage && pendingFiles.length === 0) || sending) return;
    setSending(true);
    setErr(null);
    setInput("");
    const attached = pendingImage;
    const attachedFiles = pendingFiles;
    setPendingImage(null);
    setPendingFiles([]);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

    // Optimistic user bubble
    const optimistic: Message = {
      id: `local-${Date.now()}`,
      project_id: id,
      role: "user",
      content: content || t(attached ? "chat.attachedImage" : "chat.attachedFile"),
      file_ids: [],
      image_base64: attached ? `data:${attached.mime};base64,${attached.b64}` : null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 40);

    try {
      const { job_id, user_message } = await api.sendMessage(
        id,
        optimistic.content,
        optimistic.image_base64,
        attachedFiles,
      );
      setMessages((prev) => [...prev.filter((m) => m.id !== optimistic.id), user_message]);
      await follow(job_id);
    } catch (e: any) {
      // Gönderilemeyen mesaj kaybolmasın: kutuya geri konur.
      setErr(e?.message ?? t("errors.sendFailed"));
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      setInput(content);
      setPendingImage(attached);
      setPendingFiles(attachedFiles);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally {
      setSending(false);
    }
  };

  const pickImage = async () => {
    try {
      const perm = await ImagePicker.getMediaLibraryPermissionsAsync();
      let granted = perm.granted;
      if (!granted && perm.canAskAgain) {
        const req = await ImagePicker.requestMediaLibraryPermissionsAsync();
        granted = req.granted;
      }
      if (!granted) {
        setErr(t("chat.permissionDenied"));
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        base64: true,
        quality: 0.5,
        allowsEditing: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset?.base64) return;
      const mime = asset.mimeType || "image/jpeg";
      setPendingImage({ b64: asset.base64, mime });
      Haptics.selectionAsync().catch(() => {});
    } catch (e: any) {
      setErr(e?.message ?? t("errors.generic"));
    }
  };


  const pickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["text/*", "application/json", "application/javascript", "application/xml"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset?.uri) return;
      const res = await fetch(asset.uri);
      const text = await res.text();
      setPendingFiles((prev) => [
        ...prev,
        { name: asset.name ?? "file.txt", content: text.slice(0, 60000) },
      ]);
      Haptics.selectionAsync().catch(() => {});
    } catch (e: any) {
      setErr(e?.message ?? t("errors.generic"));
    }
  };

  const deleteProject = async () => {
    if (!id) return;
    setConfirmDelete(false);
    try {
      await api.deleteProject(id);
      router.back();
    } catch (e: any) {
      setErr(e?.message ?? t("errors.generic"));
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={16}
          testID="chat-back"
        >
          <Ionicons name="chevron-back" size={26} color={theme.color.text} />
        </Pressable>
        <View style={{ flex: 1, marginHorizontal: theme.space.md }}>
          <Text style={styles.eyebrow}>{t("brand.eyebrow")}</Text>
          <Text style={styles.title} numberOfLines={1} testID="chat-title">
            {project?.title ?? messages[0]?.content?.slice(0, 40) ?? t("chats.new")}
          </Text>
        </View>
        <Pressable
          testID="chat-model"
          onPress={() => setModelPickerOpen(true)}
          hitSlop={8}
          style={styles.modelChip}
        >
          <Ionicons name="hardware-chip-outline" size={13} color={theme.color.brandGlow} />
          <Text style={styles.modelChipText} numberOfLines={1}>
            {models.find((m) => m.key === project?.model)?.label ?? t("chat.model")}
          </Text>
        </Pressable>
        <Pressable
          testID="chat-files"
          onPress={() => setFilesOpen(true)}
          hitSlop={12}
          style={{ marginRight: theme.space.md }}
        >
          <Ionicons name="folder-open-outline" size={20} color={theme.color.textDim} />
        </Pressable>
        <Pressable onPress={() => setConfirmDelete(true)} hitSlop={16} testID="chat-delete">
          <Ionicons name="trash-outline" size={20} color={theme.color.textFaint} />
        </Pressable>
      </View>

      <Modal visible={confirmDelete} transparent animationType="fade" onRequestClose={() => setConfirmDelete(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setConfirmDelete(false)}>
          <View style={styles.modalCard}>
            <Text style={styles.modalLabelText}>{t("common.confirmDelete")}</Text>
            <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end", marginTop: 8 }}>
              <Pressable testID="delete-cancel" style={styles.modalBtn} onPress={() => setConfirmDelete(false)}>
                <Text style={styles.modelLabel}>{t("common.cancel")}</Text>
              </Pressable>
              <Pressable testID="delete-confirm" style={[styles.modalBtn, { backgroundColor: theme.color.error }]} onPress={deleteProject}>
                <Text style={[styles.modelLabel, { color: "#fff" }]}>{t("common.delete")}</Text>
              </Pressable>
            </View>
          </View>
        </Pressable>
      </Modal>

      <Modal
        visible={modelPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setModelPickerOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setModelPickerOpen(false)}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t("chat.modelTitle")}</Text>
            {models.map((m) => {
              const active = project?.model === m.key;
              return (
                <Pressable
                  key={m.key}
                  testID={`model-${m.key}`}
                  onPress={() => setModel(m.key)}
                  style={[styles.modelRow, active && styles.modelRowActive]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modelLabel}>{m.label}</Text>
                    <Text style={styles.modelProvider}>{m.provider}</Text>
                  </View>
                  {active && (
                    <Ionicons name="checkmark-circle" size={20} color={theme.color.brand} />
                  )}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>

      <Modal
        visible={filesOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setFilesOpen(false)}
      >
        <View style={styles.filesSheetWrap}>
          <Pressable style={{ flex: 1 }} onPress={() => setFilesOpen(false)} />
          <View style={[styles.filesSheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={styles.filesSheetHeader}>
              <Text style={styles.modalTitle}>{t("chat.filesTitle")}</Text>
              <Pressable onPress={() => setFilesOpen(false)} hitSlop={12}>
                <Ionicons name="close" size={22} color={theme.color.textDim} />
              </Pressable>
            </View>
            {Object.keys(files).length === 0 ? (
              <Text style={styles.filesEmpty}>{t("chat.noFiles")}</Text>
            ) : (
              <FlatList
                data={Object.values(files).sort((a, b) => a.path.localeCompare(b.path))}
                keyExtractor={(f) => f.id}
                style={{ maxHeight: 420 }}
                renderItem={({ item: f }) => (
                  <Pressable
                    testID={`drawer-file-${f.id}`}
                    onPress={() => {
                      setFilesOpen(false);
                      router.push(`/file/${f.id}`);
                    }}
                    style={({ pressed }) => [styles.fileChip, { marginBottom: 6 }, pressed && { opacity: 0.85 }]}
                  >
                    <View style={[styles.langDot, { backgroundColor: tint(f.language) }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.filePath} numberOfLines={1}>{f.path}</Text>
                      <Text style={styles.fileMeta}>
                        {f.language.toUpperCase()} · {t("file.lines", { n: lineCount(f.content) })}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={theme.color.textFaint} />
                  </Pressable>
                )}
              />
            )}
          </View>
        </View>
      </Modal>

      <KeyboardAvoidingView
        enabled={keyboard}
        behavior={Platform.OS === "web" ? undefined : "padding"}
        style={{ flex: 1 }}
        keyboardVerticalOffset={0}
      >
        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator color={theme.color.brand} />
          </View>
        ) : (
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={{
              padding: theme.space.lg,
              paddingBottom: theme.space.lg,
              gap: theme.space.md,
            }}
            onContentSizeChange={() =>
              scrollRef.current?.scrollToEnd({ animated: false })
            }
            keyboardShouldPersistTaps="handled"
          >
            {messages.length === 0 && !sending && (
              <View style={styles.introBox}>
                <Ionicons name="sparkles" size={22} color={theme.color.brand} />
                <Text style={styles.introText}>{t("chat.startPrompt")}</Text>
              </View>
            )}

            {messages.map((m) => (
              <Bubble
                key={m.id}
                message={m}
                files={(m.file_ids ?? [])
                  .map((fid) => files[fid])
                  .filter(Boolean) as FileEntry[]}
                onOpenFile={(fid) => router.push(`/file/${fid}`)}
              />
            ))}

            {sending && !!job?.partial && (
              <View style={{ alignItems: "flex-start" }} testID="partial-reply">
                <View style={[styles.bubble, styles.bubbleAssistant]}>
                  <Text style={styles.bubbleTextAssistant}>{job.partial}</Text>
                </View>
              </View>
            )}

            {sending && (
              <View style={styles.thinking} testID="thinking-indicator">
                <ActivityIndicator size="small" color={theme.color.brand} />
                <Text style={styles.thinkingText}>
                  {job?.phase === "validating"
                    ? t("chat.validating")
                    : job?.writing.length
                      ? t("chat.writing", { file: job.writing[job.writing.length - 1] })
                      : t("chat.more")}
                </Text>
              </View>
            )}

            {err && (
              <View style={styles.errBox}>
                <Ionicons name="warning-outline" size={16} color={theme.color.error} />
                <Text style={styles.errText} testID="chat-error">{err}</Text>
              </View>
            )}
          </ScrollView>
        )}

        <View style={[styles.inputBar, { paddingBottom: keyboard ? 10 : Math.max(insets.bottom, 12) }]}>
          {pendingImage && (
            <View style={styles.attachedRow}>
              <Image
                source={{ uri: `data:${pendingImage.mime};base64,${pendingImage.b64}` }}
                style={styles.attachedThumb}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.attachedLabel}>{t("chat.attachedImage")}</Text>
              </View>
              <Pressable
                testID="chat-remove-image"
                onPress={() => setPendingImage(null)}
                hitSlop={12}
              >
                <Ionicons name="close-circle" size={22} color={theme.color.textFaint} />
              </Pressable>
            </View>
          )}
          {pendingFiles.map((f, i) => (
            <View key={`${f.name}-${i}`} style={styles.attachedRow}>
              <Ionicons name="document-text-outline" size={20} color={theme.color.brand} />
              <View style={{ flex: 1 }}>
                <Text style={styles.attachedLabel} numberOfLines={1}>{f.name}</Text>
              </View>
              <Pressable
                testID={`chat-remove-file-${i}`}
                onPress={() => setPendingFiles((prev) => prev.filter((_, j) => j !== i))}
                hitSlop={12}
              >
                <Ionicons name="close-circle" size={22} color={theme.color.textFaint} />
              </Pressable>
            </View>
          ))}
          <View style={styles.inputRow}>
            <Pressable
              testID="chat-attach"
              onPress={pickImage}
              disabled={sending}
              style={({ pressed }) => [
                styles.attachBtn,
                sending && { opacity: 0.4 },
                pressed && { transform: [{ scale: 0.94 }] },
              ]}
            >
              <Ionicons name="image-outline" size={22} color={theme.color.textDim} />
            </Pressable>
            <Pressable
              testID="chat-attach-file"
              onPress={pickDocument}
              disabled={sending}
              style={({ pressed }) => [
                styles.attachBtn,
                sending && { opacity: 0.4 },
                pressed && { transform: [{ scale: 0.94 }] },
              ]}
            >
              <Ionicons name="document-attach-outline" size={22} color={theme.color.textDim} />
            </Pressable>
            <TextInput
              testID="chat-input"
              value={input}
              onChangeText={setInput}
              placeholder={t("chat.placeholder")}
              placeholderTextColor={theme.color.textFaint}
              style={styles.input}
              multiline
              maxLength={20000}
              editable={!sending}
            />
            <Pressable
              testID="chat-send"
              onPress={() => send()}
              disabled={sending || (!input.trim() && !pendingImage && pendingFiles.length === 0)}
              style={({ pressed }) => [
                styles.sendBtn,
                (sending || (!input.trim() && !pendingImage && pendingFiles.length === 0)) && { opacity: 0.4 },
                pressed && { transform: [{ scale: 0.94 }] },
              ]}
            >
              <Ionicons name="arrow-up" size={20} color="#fff" />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

function Bubble({
  message, files, onOpenFile,
}: { message: Message; files: FileEntry[]; onOpenFile: (id: string) => void }) {
  const isUser = message.role === "user";
  return (
    <View style={{ alignItems: isUser ? "flex-end" : "flex-start" }}>
      <View
        style={[
          styles.bubble,
          isUser ? styles.bubbleUser : styles.bubbleAssistant,
        ]}
      >
        {!!message.image_base64 && (
          <Image
            testID="bubble-image"
            source={{ uri: message.image_base64.startsWith("data:") ? message.image_base64 : `data:image/jpeg;base64,${message.image_base64}` }}
            style={styles.bubbleImage}
            resizeMode="cover"
          />
        )}
        <Text selectable style={isUser ? styles.bubbleTextUser : styles.bubbleTextAssistant}>
          {message.content}
        </Text>
      </View>
      {!isUser && Array.isArray(files) && files.length > 0 && (
        <View style={styles.filesWrap}>
          <Text style={styles.filesLabel}>
            {t("chat.filesCount", { count: files.length })}
          </Text>
          <View style={{ gap: 6 }}>
            {files.map((f) => (
              <Pressable
                key={f.id}
                testID={`file-chip-${f.id}`}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  onOpenFile(f.id);
                }}
                style={({ pressed }) => [
                  styles.fileChip,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <View style={[styles.langDot, { backgroundColor: tint(f.language) }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.filePath} numberOfLines={1}>{f.path}</Text>
                  <Text style={styles.fileMeta}>
                    {f.language.toUpperCase()} · {t("file.lines", { n: lineCount(f.content) })}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={theme.color.textFaint} />
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

function lineCount(s: string): number {
  return s.split(/\r?\n/).length;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.color.surface },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: {
    paddingHorizontal: theme.space.lg,
    paddingTop: theme.space.md,
    paddingBottom: theme.space.md,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.color.divider,
  },
  eyebrow: {
    color: theme.color.brand, letterSpacing: 2, fontSize: 10, fontWeight: "700",
  },
  title: {
    color: theme.color.text, fontSize: theme.type.lg, fontWeight: "700",
    letterSpacing: -0.2, marginTop: 2,
  },

  introBox: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    padding: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  introText: {
    color: theme.color.textDim,
    fontSize: theme.type.sm,
    lineHeight: 20,
    flex: 1,
  },

  bubble: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: theme.radius.lg,
    maxWidth: "88%",
  },
  bubbleImage: { width: 220, height: 220, borderRadius: 12, marginBottom: 8 },
  modalLabelText: { color: theme.color.text, fontSize: theme.type.lg, lineHeight: 24 },
  modalBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: theme.radius.md, backgroundColor: theme.color.surface4 },
  bubbleUser: {
    backgroundColor: theme.color.brand,
    borderBottomRightRadius: 4,
  },
  bubbleAssistant: {
    backgroundColor: theme.color.surface2,
    borderBottomLeftRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  bubbleTextUser: {
    color: "#fff", fontSize: theme.type.base, lineHeight: 22,
  },
  bubbleTextAssistant: {
    color: theme.color.text, fontSize: theme.type.base, lineHeight: 22,
  },

  filesWrap: {
    marginTop: 8,
    width: "88%",
    gap: 6,
  },
  filesLabel: {
    color: theme.color.brand,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.5,
    marginBottom: 2,
  },
  fileChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: theme.space.md,
    paddingVertical: 10,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  langDot: { width: 8, height: 8, borderRadius: 4 },
  filePath: {
    color: theme.color.text, fontSize: 13, fontWeight: "600",
  },
  fileMeta: {
    color: theme.color.textFaint, fontSize: 10, marginTop: 2, letterSpacing: 0.5,
  },

  thinking: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  thinkingText: { color: theme.color.textDim, fontSize: theme.type.base },

  errBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: "#25100F",
  },
  errText: { color: theme.color.error, fontSize: theme.type.sm, flex: 1 },

  inputBar: {
    paddingHorizontal: theme.space.md,
    paddingTop: theme.space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.color.divider,
    backgroundColor: theme.color.surface,
  },
  input: {
    flex: 1,
    backgroundColor: theme.color.surface2,
    borderRadius: theme.radius.lg,
    paddingHorizontal: theme.space.md,
    paddingVertical: 10,
    color: theme.color.text,
    fontSize: theme.type.base,
    maxHeight: 140,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.color.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  attachBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.color.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  attachedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: theme.space.sm,
    paddingVertical: 6,
    marginBottom: 6,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  attachedThumb: { width: 36, height: 36, borderRadius: 6 },
  attachedLabel: { color: theme.color.textDim, fontSize: theme.type.sm },

  modelChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.brandSoft,
    marginRight: theme.space.md,
    maxWidth: 130,
  },
  modelChipText: {
    color: theme.color.brandGlow,
    fontSize: 10,
    fontWeight: "700",
    flexShrink: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
    padding: theme.space.xl,
  },
  modalCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.borderStrong,
    padding: theme.space.md,
    gap: 6,
  },
  modalTitle: {
    color: theme.color.text,
    fontSize: theme.type.lg,
    fontWeight: "700",
    marginBottom: theme.space.sm,
  },
  modelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: theme.space.md,
    paddingVertical: 12,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  modelRowActive: {
    borderColor: theme.color.brand,
    backgroundColor: theme.color.brandSoft,
  },
  modelLabel: { color: theme.color.text, fontSize: theme.type.base, fontWeight: "600" },
  modelProvider: { color: theme.color.textFaint, fontSize: 11, marginTop: 2 },

  filesSheetWrap: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
  filesSheet: {
    backgroundColor: theme.color.surface2,
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    padding: theme.space.lg,
  },
  filesSheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  filesEmpty: {
    color: theme.color.textDim,
    fontSize: theme.type.base,
    paddingVertical: theme.space.lg,
  },
});
