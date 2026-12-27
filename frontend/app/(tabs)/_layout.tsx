import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t, useLocale } from "@/src/i18n";
import { theme } from "@/src/theme";
import type { IconName } from "@/src/ui";

const TABS: { name: string; label: string; icon: string; testID: string }[] = [
  { name: "index", label: "nav.home", icon: "home", testID: "tab-home" },
  { name: "chats", label: "nav.chats", icon: "chatbubbles", testID: "tab-chats" },
  { name: "settings", label: "nav.settings", icon: "settings", testID: "tab-settings" },
];

export default function TabsLayout() {
  useLocale();
  const bottom = Math.max(useSafeAreaInsets().bottom, 8);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: theme.color.surface },
        tabBarActiveTintColor: theme.color.text,
        tabBarInactiveTintColor: theme.color.textFaint,
        tabBarHideOnKeyboard: true,
        tabBarLabelStyle: { fontFamily: theme.font.medium, fontSize: 12, marginTop: 2 },
        tabBarStyle: {
          backgroundColor: theme.color.surface2, borderTopColor: theme.color.border, borderTopWidth: 1, elevation: 0,
          height: 62 + bottom, paddingTop: 7, paddingBottom: bottom,
        },
      }}
      screenListeners={{ tabPress: () => { Haptics.selectionAsync().catch(() => {}); } }}
    >
      {TABS.map((x) => (
        <Tabs.Screen
          key={x.name}
          name={x.name}
          options={{
            title: t(x.label),
            tabBarButtonTestID: x.testID,
            tabBarIcon: ({ focused }) => (
              <Ionicons
                name={(focused ? x.icon : `${x.icon}-outline`) as IconName} size={24}
                color={focused ? theme.color.brand : theme.color.textFaint}
              />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
