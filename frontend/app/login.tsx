import { useEffect, useState } from "react";
import {
  ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type TextInputProps,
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
  const [signup, setSignup] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [server, setServer] = useState(session.get().server);
  const [showServer, setShowServer] = useState(!session.get().server);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [busy]);

  const ready = !!email.trim() && !!password && !!server.trim() && (!signup || !!code.trim());

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await session.setServer(server);
      const { token } = signup ? await api.register(email, password, code) : await api.login(email, password);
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
          <Text style={styles.title}>{signup ? t("login.signupTitle") : t("login.title")}</Text>

          <Field label={t("login.email")} testID="login-email" value={email} onChangeText={setEmail}
            keyboardType="email-address" autoComplete="email" textContentType="username" />
          <Field label={signup ? t("login.passwordNew") : t("login.password")} testID="login-password" value={password}
            onChangeText={setPassword} secureTextEntry autoComplete={signup ? "new-password" : "current-password"}
            textContentType={signup ? "newPassword" : "password"} onSubmitEditing={signup ? undefined : submit} />
          {signup && <Field label={t("login.code")} testID="login-code" value={code} onChangeText={setCode} onSubmitEditing={submit} />}
          {showServer && (
            <Field label={t("login.server")} testID="login-server" value={server} onChangeText={setServer}
              keyboardType="url" placeholder="forge-….onrender.com" />
          )}

          {err && (
            <View style={styles.err}>
              <Ionicons name="warning-outline" size={16} color={theme.color.error} />
              <Text style={styles.errText} testID="login-error">{err}</Text>
            </View>
          )}
          {slow && <Text style={styles.note}>{t("login.waking")}</Text>}

          <Pressable
            testID="login-submit" onPress={submit} disabled={!ready || busy} accessibilityRole="button"
            style={({ pressed }) => [styles.button, (!ready || busy || pressed) && { opacity: 0.55 }]}
          >
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{signup ? t("login.signup") : t("login.submit")}</Text>}
          </Pressable>

          <Pressable testID="login-switch" style={styles.link} onPress={() => { setSignup(!signup); setErr(null); }}>
            <Text style={styles.linkText}>{signup ? t("login.toLogin") : t("login.toSignup")}</Text>
          </Pressable>
          {!showServer && (
            <Pressable testID="login-show-server" style={styles.link} onPress={() => setShowServer(true)}>
              <Text style={[styles.linkText, { color: theme.color.textFaint }]}>{t("login.server")}</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({ label, ...props }: { label: string } & TextInputProps) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label} autoCapitalize="none" autoCorrect={false}
        placeholderTextColor={theme.color.textFaint} style={styles.input} {...props}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.color.surface },
  page: { flexGrow: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: theme.space.xl },
  form: { width: "100%", maxWidth: 400, gap: theme.space.lg },
  logo: { width: 240, height: 68, marginLeft: -4, marginBottom: 12 },
  title: { color: theme.color.text, fontSize: 28, fontWeight: "700", letterSpacing: -0.5, marginTop: -8, marginBottom: 8 },
  label: { color: theme.color.textDim, fontSize: 13, fontWeight: "600" },
  input: {
    backgroundColor: theme.color.surface2, borderColor: theme.color.borderStrong, borderWidth: 1, borderRadius: theme.radius.md,
    color: theme.color.text, fontSize: 16, paddingHorizontal: 14, height: 50,
  },
  button: { backgroundColor: theme.color.brand, borderRadius: theme.radius.md, height: 52, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  link: { alignItems: "center", paddingVertical: 6 },
  linkText: { color: theme.color.brandGlow, fontSize: 14, fontWeight: "600" },
  err: { flexDirection: "row", gap: 8, padding: theme.space.md, borderRadius: theme.radius.md, backgroundColor: "#25100F" },
  errText: { color: theme.color.error, fontSize: 14, flex: 1, lineHeight: 20 },
  note: { color: theme.color.textDim, fontSize: 13, textAlign: "center" },
});
