/** Ortak parçalar: düğme, simge düğmesi, alttan açılan sayfa, uyarı kutusu. */
import type { ComponentProps, ReactNode } from "react";
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, View,
  type StyleProp, type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t } from "@/src/i18n";
import { theme } from "@/src/theme";

export type IconName = ComponentProps<typeof Ionicons>["name"];

/** Kor renkli ana düğme. Bir ekranda yalnız bir tane bulunur. */
export function EmberButton({
  label, icon, onPress, disabled, busy, testID, accessibilityLabel, style,
}: {
  label?: string; icon?: IconName; onPress: () => void; disabled?: boolean; busy?: boolean;
  testID?: string; accessibilityLabel?: string; style?: StyleProp<ViewStyle>;
}) {
  const off = disabled || busy;
  return (
    <Pressable
      testID={testID} onPress={onPress} disabled={off} accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled: !!off, busy: !!busy }}
      style={({ pressed }) => [s.ember, label ? s.emberWide : s.emberRound, style, pressed && { transform: [{ scale: 0.96 }] }]}
    >
      {disabled && !busy ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.surface4 }]} />
      ) : (
        <LinearGradient colors={theme.ember} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      )}
      {busy ? (
        <ActivityIndicator size="small" color={theme.color.onBrand} />
      ) : (
        icon && <Ionicons name={icon} size={20} color={disabled ? theme.color.textFaint : theme.color.onBrand} />
      )}
      {label && <Text style={[s.emberText, disabled && !busy && { color: theme.color.textFaint }]}>{label}</Text>}
    </Pressable>
  );
}

export function IconButton({
  icon, label, onPress, testID, color = theme.color.textDim, filled, disabled,
}: {
  icon: IconName; label: string; onPress: () => void; testID?: string; color?: string; filled?: boolean; disabled?: boolean;
}) {
  return (
    <Pressable
      testID={testID} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [
        s.icon, filled && { backgroundColor: theme.color.surface2 },
        pressed && { backgroundColor: theme.color.surface3 }, disabled && { opacity: 0.4 },
      ]}
    >
      <Ionicons name={icon} size={22} color={color} />
    </Pressable>
  );
}

/** Alttan açılan sayfa. Boşluğa dokununca kapanır. */
export function Sheet({
  open, onClose, title, children,
}: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: "rgba(4,6,9,0.66)" }}>
        <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel={t("common.close")} />
        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
          {title && <Text style={s.sheetTitle} numberOfLines={1}>{title}</Text>}
          <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function SheetRow({
  icon, label, note, onPress, testID, danger, selected, disabled,
}: {
  icon?: IconName; label: string; note?: string; onPress: () => void; testID?: string;
  danger?: boolean; selected?: boolean; disabled?: boolean;
}) {
  const color = danger ? theme.color.error : theme.color.text;
  return (
    <Pressable
      testID={testID} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [s.row, pressed && { backgroundColor: theme.color.surface3 }, disabled && { opacity: 0.4 }]}
    >
      {icon && <Ionicons name={icon} size={21} color={danger ? theme.color.error : theme.color.textDim} />}
      <View style={{ flex: 1 }}>
        <Text style={[s.rowText, { color }]} numberOfLines={1}>{label}</Text>
        {note && <Text style={s.rowNote} numberOfLines={2}>{note}</Text>}
      </View>
      {selected && <Ionicons name="checkmark" size={22} color={theme.color.brand} />}
    </Pressable>
  );
}

/** Silme onayı. */
export function ConfirmSheet({
  open, onClose, onConfirm, text,
}: { open: boolean; onClose: () => void; onConfirm: () => void; text: string }) {
  return (
    <Sheet open={open} onClose={onClose}>
      <Text style={s.confirmText}>{text}</Text>
      <View style={s.confirmRow}>
        <Pressable testID="confirm-cancel" accessibilityRole="button" onPress={onClose} style={s.plain}>
          <Text style={s.plainText}>{t("common.cancel")}</Text>
        </Pressable>
        <Pressable
          testID="confirm-delete" accessibilityRole="button" onPress={onConfirm}
          style={[s.plain, { backgroundColor: theme.color.danger }]}
        >
          <Text style={[s.plainText, { color: "#fff" }]}>{t("common.delete")}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

export function ErrorBox({
  text, onRetry, action = t("common.retry"), testID, style,
}: { text: string; onRetry?: () => void; action?: string; testID?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.err, style]} accessibilityRole="alert">
      <Text style={s.errText} testID={testID} numberOfLines={6}>{text}</Text>
      {onRetry && (
        <Pressable onPress={onRetry} hitSlop={12} accessibilityRole="button" testID={testID && `${testID}-action`}>
          <Text style={s.errAction}>{action}</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  ember: { overflow: "hidden", alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 },
  emberRound: { width: 44, height: 44, borderRadius: 22 },
  emberWide: { height: 52, borderRadius: theme.radius.md, paddingHorizontal: 20 },
  emberText: { color: theme.color.onBrand, fontFamily: theme.font.strong, fontSize: 16 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  backdrop: { flex: 1 },
  sheet: {
    backgroundColor: theme.color.surface2, borderTopLeftRadius: theme.radius.sheet, borderTopRightRadius: theme.radius.sheet,
    paddingHorizontal: 12, paddingTop: 18, maxHeight: "78%", width: "100%", maxWidth: 640, alignSelf: "center",
  },
  sheetTitle: { color: theme.color.text, fontFamily: theme.font.title, fontSize: 20, paddingHorizontal: 12, paddingBottom: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 54, paddingVertical: 8, paddingHorizontal: 12, borderRadius: theme.radius.md },
  rowText: { fontFamily: theme.font.medium, fontSize: 16 },
  rowNote: { color: theme.color.textDim, fontFamily: theme.font.body, fontSize: 13, lineHeight: 18, marginTop: 1 },
  confirmText: { color: theme.color.text, fontFamily: theme.font.medium, fontSize: 17, lineHeight: 25, paddingHorizontal: 12, paddingBottom: 18 },
  confirmRow: { flexDirection: "row", gap: 10, paddingHorizontal: 12, paddingBottom: 6 },
  plain: { flex: 1, height: 50, borderRadius: theme.radius.md, backgroundColor: theme.color.surface4, alignItems: "center", justifyContent: "center" },
  plainText: { color: theme.color.text, fontFamily: theme.font.strong, fontSize: 16 },
  err: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: theme.radius.md, backgroundColor: theme.color.errorSoft },
  errText: { flex: 1, color: theme.color.error, fontFamily: theme.font.body, fontSize: 14, lineHeight: 20 },
  errAction: { color: theme.color.text, fontFamily: theme.font.strong, fontSize: 14 },
});
