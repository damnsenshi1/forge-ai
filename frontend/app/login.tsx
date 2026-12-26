import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { t, useLocale } from "@/src/i18n";
import { session } from "@/src/session";
import { theme } from "@/src/theme";

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  useLocale();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const passwordRef = useRef<TextInput>(null);

  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [busy]);

  const ready = !!email.trim() && !!password;

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const { token } = await api.login(email, password);
      await session.signIn(token);
    } catch (e: any) {
      setErr(e?.message ?? t("errors.generic"));
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === "web" ? undefined : "padding"}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.page, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24 }]}
      >
        <View style={styles.form}>
          <Image source={require("../assets/images/logo.png")} style={styles.logo} resizeMode="contain" accessibilityLabel="Forge AI" />

          <View style={{ gap: 6 }}>
            <Text style={styles.label}>{t("login.email")}</Text>
            <TextInput
              testID="login-email" accessibilityLabel={t("login.email")} value={email} onChangeText={setEmail} style={styles.input}
              autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="username"
              returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()}
            />
          </View>
          <View style={{ gap: 6 }}>
            <Text style={styles.label}>{t("login.password")}</Text>
            <View>
              <TextInput
                ref={passwordRef} testID="login-password" accessibilityLabel={t("login.password")} value={password} onChangeText={setPassword}
                style={[styles.input, { paddingRight: 52 }]} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false}
                autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={submit}
              />
              <Pressable
                testID="login-show" accessibilityRole="button" accessibilityLabel={show ? t("login.hide") : t("login.show")}
                onPress={() => setShow(!show)} style={styles.eye}
              >
                <Ionicons name={show ? "eye-off-outline" : "eye-outline"} size={22} color={theme.color.textDim} />
              </Pressable>
            </View>
            <Text style={styles.hint}>{t("login.first")}</Text>
          </View>

          {err && (
            <View style={styles.err}>
              <Ionicons name="warning-outline" size={16} color={theme.color.error} />
              <Text style={styles.errText} testID="login-error">{err}</Text>
            </View>
          )}

          <Pressable
            testID="login-submit" onPress={submit} disabled={!ready || busy} accessibilityRole="button"
            style={({ pressed }) => [styles.button, (!ready || busy || pressed) && { opacity: 0.55 }]}
          >
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{t("login.submit")}</Text>}
          </Pressable>
          {slow && <Text style={styles.note}>{t("login.waking")}</Text>}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.color.surface },
  page: { flexGrow: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: theme.space.xl },
  form: { width: "100%", maxWidth: 400, gap: theme.space.lg },
  logo: { width: 264, height: 75, alignSelf: "center", marginBottom: 24 },
  eye: { position: "absolute", right: 0, top: 0, width: 50, height: 50, alignItems: "center", justifyContent: "center" },
  hint: { color: theme.color.textFaint, fontSize: 13, lineHeight: 18 },
  label: { color: theme.color.textDim, fontSize: 13, fontWeight: "600" },
  input: {
    backgroundColor: theme.color.surface2, borderColor: theme.color.borderStrong, borderWidth: 1, borderRadius: theme.radius.md,
    color: theme.color.text, fontSize: 16, paddingHorizontal: 14, height: 50,
  },
  button: { backgroundColor: theme.color.brand, borderRadius: theme.radius.md, height: 52, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  err: { flexDirection: "row", gap: 8, padding: theme.space.md, borderRadius: theme.radius.md, backgroundColor: "#25100F" },
  errText: { color: theme.color.error, fontSize: 14, flex: 1, lineHeight: 20 },
  note: { color: theme.color.textDim, fontSize: 13, textAlign: "center" },
});
