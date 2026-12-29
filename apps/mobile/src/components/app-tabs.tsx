import { Tabs } from "expo-router/js-tabs";
import { useTranslation } from "react-i18next";

import { FloatingTabBar } from "@/components/floating-tab-bar";
import { useTheme } from "@/hooks/use-theme";

/**
 * The five tabs (specs 0106, 0108). JavaScript tabs rather than NativeTabs, because
 * the system tab bar can't float or be styled this way. Any other destination
 * goes on the root stack, not here. backBehavior sends Android back to Home
 * before it exits (spec 0102 AC-5).
 */
export default function AppTabs() {
  const { t } = useTranslation();
  const theme = useTheme();

  return (
    <Tabs
      backBehavior="initialRoute"
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: theme.bg } }}
    >
      <Tabs.Screen name="index" options={{ title: t("nav.home") }} />
      <Tabs.Screen name="search" options={{ title: t("nav.search") }} />
      <Tabs.Screen name="my-bar" options={{ title: t("nav.myBar") }} />
      <Tabs.Screen name="saved" options={{ title: t("saved.title") }} />
      <Tabs.Screen name="menu" options={{ title: t("nav.menu") }} />
    </Tabs>
  );
}
