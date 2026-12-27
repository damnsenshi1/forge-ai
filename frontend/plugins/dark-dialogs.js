// Alttan açılan sayfalar ayrı bir Android penceresidir; onlarda da alt sistem çubuğu koyu kalsın.
const { withAndroidStyles } = require("expo/config-plugins");

const ITEMS = {
  "android:windowNoTitle": "true",
  "android:windowIsFloating": "false",
  "android:windowBackground": "@android:color/transparent",
  "android:windowDrawsSystemBarBackgrounds": "true",
  "android:statusBarColor": "@android:color/transparent",
  "android:navigationBarColor": "@android:color/transparent",
  "android:windowLightNavigationBar": "false",
  "android:enforceNavigationBarContrast": "false",
};

module.exports = (config) =>
  withAndroidStyles(config, (c) => {
    const styles = (c.modResults.resources.style ?? []).filter((s) => s.$.name !== "Theme.FullScreenDialog");
    // tools:targetApi yoksa derleme eski Android uyarısı verir; öznitelikler eskide yok sayılır.
    c.modResults.resources.$ = { ...c.modResults.resources.$, "xmlns:tools": "http://schemas.android.com/tools" };
    styles.push({
      $: { name: "Theme.FullScreenDialog", "tools:ignore": "NewApi" },
      item: Object.entries(ITEMS).map(([name, value]) => ({ $: { name }, _: value })),
    });
    c.modResults.resources.style = styles;
    return c;
  });
