/** İstek kutusu: yazı, görsel ve dosya eki. Ana sayfada ve sohbette aynıdır. */
import { useState } from "react";
import { Image, Platform, StyleSheet, Text, TextInput, View, type TextInput as Input } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";

import type { TextAttachment } from "@/src/api";
import { t } from "@/src/i18n";
import { theme } from "@/src/theme";
import { EmberButton, IconButton } from "@/src/ui";

export type Draft = { text: string; image: { b64: string; mime: string } | null; files: TextAttachment[] };
export const emptyDraft: Draft = { text: "", image: null, files: [] };
export const hasContent = (d: Draft) => !!d.text.trim() || !!d.image || d.files.length > 0;

export function Composer({
  value, onChange, onSubmit, onError, placeholder, action, busy, locked, tall, inputRef,
}: {
  value: Draft; onChange: (fn: (d: Draft) => Draft) => void; onSubmit: () => void; onError: (text: string) => void;
  placeholder: string; action?: string; busy?: boolean; locked?: boolean; tall?: boolean; inputRef?: React.Ref<Input>;
}) {
  const [focused, setFocused] = useState(false);
  const ready = hasContent(value);

  const pickImage = async () => {
    try {
      let perm = await ImagePicker.getMediaLibraryPermissionsAsync();
      if (!perm.granted && perm.canAskAgain) perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return onError(t("chat.permissionDenied"));
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, quality: 0.5 });
      const asset = r.canceled ? null : r.assets[0];
      if (!asset?.base64) return;
      const image = { b64: asset.base64, mime: asset.mimeType || "image/jpeg" };
      onChange((d) => ({ ...d, image }));
      Haptics.selectionAsync().catch(() => {});
    } catch (e: any) {
      onError(e?.message ?? t("errors.generic"));
    }
  };

  const pickFile = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({
        type: ["text/*", "application/json", "application/javascript", "application/xml"], copyToCacheDirectory: true,
      });
      const asset = r.canceled ? null : r.assets[0];
      if (!asset?.uri) return;
      const content = (await (await fetch(asset.uri)).text()).slice(0, 60000);
      onChange((d) => ({ ...d, files: [...d.files, { name: asset.name ?? "dosya.txt", content }] }));
      Haptics.selectionAsync().catch(() => {});
    } catch (e: any) {
      onError(e?.message ?? t("errors.generic"));
    }
  };

  return (
    // Kenar, ana düğmenin olduğu köşeden kor gibi ısınır.
    <LinearGradient
      colors={ready || focused
        ? [theme.color.borderStrong, theme.color.borderStrong, "#A8502B", theme.ember[1]]
        : [theme.color.borderStrong, theme.color.borderStrong, theme.color.borderStrong, "#7A452F"]}
      locations={[0, 0.45, 0.8, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.edge}
    >
      <View style={s.box}>
        {(value.image || value.files.length > 0) && (
          <View style={{ gap: 6, marginBottom: 8 }}>
            {value.image && (
              <View style={s.attached}>
                <Image source={{ uri: `data:${value.image.mime};base64,${value.image.b64}` }} style={s.thumb} />
                <Text style={s.attachedText}>{t("chat.attachedImage")}</Text>
                <IconButton icon="close" label={t("chat.removeImage")} testID="chat-remove-image" onPress={() => onChange((d) => ({ ...d, image: null }))} />
              </View>
            )}
            {value.files.map((f, i) => (
              <View key={`${f.name}-${i}`} style={s.attached}>
                <View style={[s.thumb, s.fileThumb]}><Ionicons name="document-text-outline" size={20} color={theme.color.textDim} /></View>
                <Text style={s.attachedText} numberOfLines={1}>{f.name}</Text>
                <IconButton
                  icon="close" label={t("common.delete")} testID={`chat-remove-file-${i}`}
                  onPress={() => onChange((d) => ({ ...d, files: d.files.filter((_, j) => j !== i) }))}
                />
              </View>
            ))}
          </View>
        )}
        <TextInput
          ref={inputRef} testID="chat-input" value={value.text} onChangeText={(text) => onChange((d) => ({ ...d, text }))}
          placeholder={placeholder} placeholderTextColor={theme.color.textFaint} multiline maxLength={20000} editable={!busy}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} accessibilityLabel={placeholder}
          style={[s.input, tall && { minHeight: 76 }, Platform.OS === "web" && ({ outlineStyle: "none" } as any)]}
        />
        <View style={s.bar}>
          <IconButton icon="image-outline" label={t("chat.attach")} testID="chat-attach" onPress={pickImage} disabled={busy} />
          <IconButton icon="attach-outline" label={t("chat.attachFile")} testID="chat-attach-file" onPress={pickFile} disabled={busy} />
          <View style={{ flex: 1 }} />
          <EmberButton
            testID="chat-send" onPress={onSubmit} disabled={!ready || locked} busy={busy} accessibilityLabel={action ?? t("chat.send")}
            label={action} icon={action ? undefined : "arrow-up"} style={action ? s.action : undefined}
          />
        </View>
      </View>
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  edge: { borderRadius: 20, padding: 1.5 },
  box: { backgroundColor: theme.color.surface2, borderRadius: 18.5, paddingTop: 12, paddingHorizontal: 8, paddingBottom: 8 },
  input: {
    color: theme.color.text, fontFamily: theme.font.body, fontSize: 16, lineHeight: 23, paddingHorizontal: 8, paddingTop: 2, paddingBottom: 8,
    maxHeight: 150, minHeight: 34, textAlignVertical: "top",
  },
  bar: { flexDirection: "row", alignItems: "center" },
  action: { height: 44, minWidth: 84, borderRadius: 13 },
  attached: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: theme.color.surface3, borderRadius: theme.radius.md, padding: 5 },
  thumb: { width: 42, height: 42, borderRadius: theme.radius.sm },
  fileThumb: { alignItems: "center", justifyContent: "center", backgroundColor: theme.color.surface4 },
  attachedText: { flex: 1, color: theme.color.text, fontFamily: theme.font.medium, fontSize: 14 },
});
