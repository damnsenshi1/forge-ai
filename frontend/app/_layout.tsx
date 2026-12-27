import * as NavigationBar from "expo-navigation-bar";
import { RedHatDisplay_700Bold } from "@expo-google-fonts/red-hat-display/700Bold";
import { RedHatMono_400Regular } from "@expo-google-fonts/red-hat-mono/400Regular";
import { RedHatText_400Regular } from "@expo-google-fonts/red-hat-text/400Regular";
import { RedHatText_500Medium } from "@expo-google-fonts/red-hat-text/500Medium";
import { RedHatText_600SemiBold } from "@expo-google-fonts/red-hat-text/600SemiBold";
import { useFonts } from "expo-font";
import { Platform } from "react-native";
import { router, Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";

import { useIconFonts } from "@/src/hooks/use-icon-fonts";
import { restoreLocale } from "@/src/i18n";
import { listenTaps, push } from "@/src/notify";
import { session, useSession } from "@/src/session";
import { theme } from "@/src/theme";

// Keep the native splash visible from cold start until icon fonts register.
// Required because @expo/vector-icons' componentDidMount fallback fires
// Font.loadAsync against a broken vendor path if any <Icon> mounts before
// the family is registered — which throws on Android Expo Go.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [icons, iconError] = useIconFonts();
  const [text, textError] = useFonts({
    RedHatDisplay_700Bold, RedHatMono_400Regular, RedHatText_400Regular, RedHatText_500Medium, RedHatText_600SemiBold,
  });
  const loaded = icons && text;
  const error = iconError || textError;
  const { ready, token } = useSession();

  useEffect(() => {
    // Alt sistem çubuğu da koyu olsun.
    if (Platform.OS === "android") NavigationBar.setStyle("dark");
    void restoreLocale();
    void session.restore();
  }, []);

  // Giriş yapılmışsa bildirim iznini iste, telefonu kaydet ve bildirimden gelen sohbeti aç.
  useEffect(() => {
    if (!token || !ready || (!loaded && !error)) return;
    void push.sync(true);
    return listenTaps((id) => setTimeout(() => router.navigate(`/project/${id}`), 50));
  }, [token, ready, loaded, error]);

  useEffect(() => {
    if (ready && (loaded || error)) {
      SplashScreen.hideAsync();
    }
  }, [ready, loaded, error]);

  // If the CDN is unreachable we fall through on error rather than wedging
  // the app — icons will tofu, but the app still boots.
  if (!ready || (!loaded && !error)) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.color.surface }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.color.surface },
            animation: "fade",
          }}
        >
          <Stack.Protected guard={!!token}>
            <Stack.Screen name="index" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="project/[id]" />
            <Stack.Screen name="file/[fileId]" />
            <Stack.Screen name="preview/[id]" />
          </Stack.Protected>
          <Stack.Protected guard={!token}>
            <Stack.Screen name="login" />
          </Stack.Protected>
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
