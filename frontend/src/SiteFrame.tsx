import { Linking } from "react-native";
import { WebView } from "react-native-webview";

import { canOpen, parseMessage, type FrameMessage } from "@/src/preview";

/** Gerçek bir adres değildir; sayfanın tarayıcı deposu çalışsın diye kök adres verilir. */
const BASE = "https://onizleme.forge.invalid/";

/** Yazılan siteyi çerçeve içinde çalıştırır. `still` ise yalnız resim gibi durur. */
export function SiteFrame({
  html, onMessage, still,
}: { html: string; onMessage?: (m: FrameMessage) => void; still?: boolean }) {
  return (
    <WebView
      testID="site-frame"
      source={{ html, baseUrl: BASE }}
      originWhitelist={["*"]}
      // Ekran geçişinde Android WebView çökmesine karşı bilinen önlem: tam opak olmasın.
      style={{ flex: 1, backgroundColor: "#fff", opacity: 0.99, overflow: "hidden" }}
      scrollEnabled={!still}
      showsVerticalScrollIndicator={!still}
      showsHorizontalScrollIndicator={false}
      setSupportMultipleWindows={false}
      allowFileAccess={false}
      mixedContentMode="compatibility"
      onMessage={(e) => {
        const m = parseMessage(e.nativeEvent.data);
        if (m) onMessage?.(m);
      }}
      onShouldStartLoadWithRequest={(r) => {
        if (r.isTopFrame === false || r.url.startsWith(BASE) || r.url.startsWith("about:")) return true;
        if (!still && canOpen(r.url)) Linking.openURL(r.url).catch(() => {});
        return false;
      }}
    />
  );
}
