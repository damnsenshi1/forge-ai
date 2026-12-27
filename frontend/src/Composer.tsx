/** İstek kutusu: yazı, görsel ve dosya eki. Ana sayfada ve sohbette aynıdır. */
import { useState } from "react";
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInput as Input } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";

import type { Asset, TextAttachment } from "@/src/api";
import { t } from "@/src/i18n";
import { theme } from "@/src/theme";
import { EmberButton, IconButton } from "@/src/ui";

/** `asset` dolduysa resim projeye yüklenmiştir; gönderim yarıda kalırsa ikinci kez yüklenmez. */
export type DraftImage = { uri: string; data: string; name: string; asset?: Asset };
export type Draft = { text: string; images: DraftImage[]; files: TextAttachment[] };
export const emptyDraft: Draft = { text: "", images: [], files: [] };
export const hasContent = (d: Draft) => !!d.text.trim() || d.images.length > 0 || d.files.length > 0;

const MAX_IMAGES = 8;
const MAX_SIDE = 1600;

/** Telefon fotoğrafını siteye uygun boya indirir; logonun saydam zemini korunur. */
async function prepare(asset: ImagePicker.ImagePickerAsset): Promise<DraftImage> {
  const clear = /png|webp/i.test(asset.mimeType ?? "") || /\.(png|webp)$/i.test(asset.fileName ?? asset.uri);
  const context = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > MAX_SIDE) {
    context.resize(asset.width >= asset.height ? { width: MAX_SIDE } : { height: MAX_SIDE });
  }
  const image = await context.renderAsync();
  let out = await image.saveAsync({ format: clear ? SaveFormat.PNG : SaveFormat.JPEG, compress: 0.8, base64: true });
  let type = clear ? "png" : "jpeg";
  if ((out.base64?.length ?? 0) > 5_500_000) {
    out = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: true });
    type = "jpeg";
  }
  const data = `data:image/${type};base64,${(out.base64 ?? "").replace(/^data:[^,]+,/, "")}`;
  return { uri: Platform.OS === "web" ? data : out.uri, data, name: asset.fileName ?? "" };
}

export function Composer({
  value, onChange, onSubmit, onError, placeholder, action, busy, locked, tall, inputRef,
}: {
  value: Draft; onChange: (fn: (d: Draft) => Draft) => void; onSubmit: () => void; onError: (text: string) => void;
  placeholder: string; action?: string; busy?: boolean; locked?: boolean; tall?: boolean; inputRef?: React.Ref<Input>;
}) {
  const [focused, setFocused] = useState(false);
  const [picking, setPicking] = useState(false);
  const ready = hasContent(value);

  const pickImage = async () => {
    try {
      let perm = await ImagePicker.getMediaLibraryPermissionsAsync();
      if (!perm.granted && perm.canAskAgain) perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return onError(t("chat.permissionDenied"));
      const room = MAX_IMAGES - value.images.length;
      if (room < 1) return onError(t("chat.maxImages", { n: MAX_IMAGES }));
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: room, orderedSelection: true });
      if (r.canceled) return;
      setPicking(true);
      for (const asset of r.assets.slice(0, room)) {
        const image = await prepare(asset);
        onChange((d) => ({ ...d, images: [...d.images, image] }));
      }
      if (r.assets.length > room) onError(t("chat.maxImages", { n: MAX_IMAGES }));
      Haptics.selectionAsync().catch(() => {});
    } catch (e: any) {
      onError(e?.message ?? t("errors.generic"));
    } finally {
      setPicking(false);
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
        {(value.images.length > 0 || value.files.length > 0) && (
          <View style={{ gap: 6, marginBottom: 8 }}>
            {value.images.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
                {value.images.map((img, i) => (
                  <View key={`${img.uri.slice(-40)}-${i}`}>
                    <Image source={{ uri: img.uri }} style={s.image} resizeMode="cover" accessibilityLabel={t("chat.attachedImage")} />
                    <Pressable
                      testID={`chat-remove-image-${i}`} accessibilityRole="button" accessibilityLabel={t("chat.removeImage")} hitSlop={8} style={s.remove}
                      onPress={() => onChange((d) => ({ ...d, images: d.images.filter((_, j) => j !== i) }))}
                    >
                      <Ionicons name="close" size={16} color="#fff" />
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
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
          <IconButton icon="image-outline" label={t("chat.attach")} testID="chat-attach" onPress={pickImage} disabled={busy || picking} />
          {picking && <ActivityIndicator size="small" color={theme.color.brand} />}
          <IconButton icon="attach-outline" label={t("chat.attachFile")} testID="chat-attach-file" onPress={pickFile} disabled={busy} />
          <View style={{ flex: 1 }} />
          <EmberButton
            testID="chat-send" onPress={onSubmit} disabled={!ready || locked || picking} busy={busy} accessibilityLabel={action ?? t("chat.send")}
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
  image: { width: 72, height: 72, borderRadius: theme.radius.md, backgroundColor: theme.color.surface4 },
  remove: { position: "absolute", top: 4, right: 4, width: 26, height: 26, borderRadius: 13, backgroundColor: "rgba(8,10,14,0.78)", alignItems: "center", justifyContent: "center" },
  thumb: { width: 42, height: 42, borderRadius: theme.radius.sm },
  fileThumb: { alignItems: "center", justifyContent: "center", backgroundColor: theme.color.surface4 },
  attachedText: { flex: 1, color: theme.color.text, fontFamily: theme.font.medium, fontSize: 14 },
});
