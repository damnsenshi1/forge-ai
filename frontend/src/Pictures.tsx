/** Forge'un çizdiği resimler; dokununca tam ekran açılır. */
import { useEffect, useState } from "react";
import { Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { assetUrl, type Asset } from "@/src/api";
import { t } from "@/src/i18n";
import { theme } from "@/src/theme";
import { IconButton, type IconName } from "@/src/ui";
import { downloadPicture, sharePicture } from "@/src/zip";

export function Pictures({ items, attempt }: { items: Asset[]; attempt: (work: () => Promise<unknown>) => void }) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<Asset | null>(null);
  return (
    <View style={{ gap: 12, marginTop: 4 }}>
      {items.map((a) => (
        <View key={a.id} style={s.card}>
          <Pressable testID="picture" accessibilityRole="imagebutton" accessibilityLabel={t("chat.picture")} onPress={() => setOpen(a)}>
            <Picture asset={a} />
          </Pressable>
          <View style={s.actions}>
            <Action icon="download-outline" label={t("picture.save")} testID="picture-save" onPress={() => attempt(() => downloadPicture(a))} />
            <Action icon="share-social-outline" label={t("picture.share")} testID="picture-share" onPress={() => attempt(() => sharePicture(a))} />
          </View>
        </View>
      ))}
      <Modal visible={!!open} transparent animationType="fade" onRequestClose={() => setOpen(null)} statusBarTranslucent navigationBarTranslucent>
        <View style={s.full}>
          {open && <Image source={{ uri: assetUrl(open) }} style={{ flex: 1 }} resizeMode="contain" accessibilityLabel={t("chat.picture")} />}
          <View style={{ position: "absolute", top: insets.top + 8, right: 12 }}>
            <IconButton filled icon="close" color="#fff" label={t("common.close")} testID="picture-close" onPress={() => setOpen(null)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

/** Resmin kendi oranında; ölçü gelene kadar kare yer tutar. */
function Picture({ asset }: { asset: Asset }) {
  const uri = assetUrl(asset);
  const [ratio, setRatio] = useState(1);
  useEffect(() => {
    let alive = true;
    Image.getSize(uri, (w, h) => { if (alive && w && h) setRatio(Math.min(2.2, Math.max(0.6, w / h))); }, () => {});
    return () => { alive = false; };
  }, [uri]);
  return <Image source={{ uri }} resizeMode="cover" style={{ width: "100%", aspectRatio: ratio, backgroundColor: theme.color.surface3 }} />;
}

function Action({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.action, pressed && { backgroundColor: theme.color.surface3 }]}>
      <Ionicons name={icon} size={19} color={theme.color.textDim} />
      <Text style={s.actionText}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: theme.color.surface2, borderRadius: theme.radius.lg, overflow: "hidden" },
  actions: { flexDirection: "row" },
  action: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 52 },
  actionText: { color: theme.color.text, fontFamily: theme.font.strong, fontSize: 15 },
  full: { flex: 1, backgroundColor: "#05070A" },
});
