import { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Platform,
  TextInput,
  KeyboardAvoidingView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as Clipboard from "expo-clipboard";

import { theme } from "@/src/theme";
import { api, type FileEntry } from "@/src/api";
import { t, useLocale } from "@/src/i18n";

export default function FileViewer() {
  const { fileId } = useLocalSearchParams<{ fileId: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  useLocale();

  const [file, setFile] = useState<FileEntry | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!fileId) return;
    api.getFile(fileId)
      .then(setFile)
      .catch((e) => setErr(e?.message ?? t("errors.loadFailed")));
  }, [fileId]);

  const startEdit = () => {
    if (!file) return;
    setDraft(file.content);
    setEditing(true);
    Haptics.selectionAsync().catch(() => {});
  };

  const save = async () => {
    if (!file || saving) return;
    setSaving(true);
    try {
      const updated = await api.updateFile(file.id, draft);
      setFile(updated);
      setEditing(false);
      setSaved(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setTimeout(() => setSaved(false), 1600);
    } catch (e: any) {
      setErr(e?.message ?? t("errors.generic"));
    } finally {
      setSaving(false);
    }
  };

  const copy = async () => {
    if (!file) return;
    try {
      await Clipboard.setStringAsync(file.content);
      setCopied(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setTimeout(() => setCopied(false), 1600);
    } catch {}
  };

  if (err) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <Header title="—" onBack={() => router.back()} />
        <View style={styles.centered}>
          <Text style={styles.err}>{err}</Text>
        </View>
      </View>
    );
  }

  if (!file) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <Header title="…" onBack={() => router.back()} />
        <View style={styles.centered}>
          <ActivityIndicator color={theme.color.brand} />
        </View>
      </View>
    );
  }

  const lines = file.content.split(/\r?\n/);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <Header title={file.path} onBack={() => router.back()} />

      <View style={styles.metaRow}>
        <View style={styles.langChip}>
          <Text style={styles.langChipText}>{file.language.toUpperCase()}</Text>
        </View>
        <Text style={styles.metaText}>
          {t("file.lines", { n: lines.length })} · {t("file.chars", { n: file.content.length })}
        </Text>
        <View style={{ flex: 1 }} />
        {editing ? (
          <>
            <Pressable
              testID="file-cancel-edit"
              onPress={() => setEditing(false)}
              style={({ pressed }) => [styles.copyBtn, pressed && { opacity: 0.85 }]}
            >
              <Ionicons name="close" size={14} color={theme.color.text} />
              <Text style={styles.copyBtnText}>{t("file.cancel")}</Text>
            </Pressable>
            <Pressable
              testID="file-save"
              onPress={save}
              disabled={saving}
              style={({ pressed }) => [
                styles.copyBtn,
                { backgroundColor: theme.color.brand, borderColor: theme.color.brand },
                (pressed || saving) && { opacity: 0.85 },
              ]}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name="checkmark" size={14} color="#fff" />
              )}
              <Text style={[styles.copyBtnText, { color: "#fff" }]}>{t("file.save")}</Text>
            </Pressable>
          </>
        ) : (
          <Pressable
            testID="file-edit"
            onPress={startEdit}
            style={({ pressed }) => [
              styles.copyBtn,
              saved && { backgroundColor: theme.color.success },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Ionicons
              name={saved ? "checkmark" : "create-outline"}
              size={14}
              color={saved ? "#fff" : theme.color.text}
            />
            <Text style={[styles.copyBtnText, saved && { color: "#fff" }]}>
              {saved ? t("file.saved") : t("file.edit")}
            </Text>
          </Pressable>
        )}
        <Pressable
          testID="file-copy"
          onPress={copy}
          style={({ pressed }) => [
            styles.copyBtn,
            copied && { backgroundColor: theme.color.success },
            pressed && { opacity: 0.85 },
          ]}
        >
          <Ionicons
            name={copied ? "checkmark" : "copy-outline"}
            size={14}
            color={copied ? "#fff" : theme.color.text}
          />
          <Text style={[styles.copyBtnText, copied && { color: "#fff" }]}>
            {copied ? t("file.copied") : t("file.copy")}
          </Text>
        </Pressable>
      </View>

      {editing ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1 }}
        >
          <TextInput
            testID="file-editor"
            value={draft}
            onChangeText={setDraft}
            multiline
            autoCorrect={false}
            autoCapitalize="none"
            spellCheck={false}
            style={styles.editor}
            textAlignVertical="top"
          />
        </KeyboardAvoidingView>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: theme.space.md,
            paddingVertical: theme.space.md,
            paddingBottom: 60,
          }}
        >
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View>
              {lines.map((line, i) => (
                <View key={i} style={styles.codeRow}>
                  <Text style={styles.gutter}>{String(i + 1).padStart(3, " ")}</Text>
                  <Text style={styles.code}>{line || " "}</Text>
                </View>
              ))}
            </View>
          </ScrollView>
        </ScrollView>
      )}
    </View>
  );
}

function Header({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={16} testID="file-back">
        <Ionicons name="chevron-back" size={26} color={theme.color.text} />
      </Pressable>
      <View style={{ flex: 1, marginLeft: theme.space.sm }}>
        <Text style={styles.eyebrow}>DOSYA</Text>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.color.surface },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  err: { color: theme.color.error, fontSize: theme.type.base },
  header: {
    paddingHorizontal: theme.space.lg,
    paddingTop: theme.space.md,
    paddingBottom: theme.space.md,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.color.divider,
  },
  eyebrow: { color: theme.color.brand, letterSpacing: 2, fontSize: 10, fontWeight: "700" },
  title: {
    color: theme.color.text, fontSize: theme.type.base, fontWeight: "600",
    marginTop: 2,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: theme.space.lg,
    paddingVertical: theme.space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.color.divider,
    backgroundColor: theme.color.surface2,
  },
  langChip: {
    paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.brandSoft,
  },
  langChipText: {
    color: theme.color.brandGlow, fontSize: 10, fontWeight: "700", letterSpacing: 1,
  },
  metaText: { color: theme.color.textDim, fontSize: 11 },
  copyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.border,
  },
  copyBtnText: { color: theme.color.text, fontSize: 11, fontWeight: "600" },
  codeRow: { flexDirection: "row", alignItems: "flex-start" },
  gutter: {
    color: theme.color.textFaint,
    fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }),
    fontSize: 12,
    minWidth: 36,
    textAlign: "right",
    marginRight: theme.space.md,
    userSelect: "none" as any,
  },
  code: {
    color: theme.color.text,
    fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }),
    fontSize: 12,
    lineHeight: 18,
  },
  editor: {
    flex: 1,
    color: theme.color.text,
    fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }),
    fontSize: 12,
    lineHeight: 18,
    padding: theme.space.md,
    backgroundColor: theme.color.surface,
  },
});
