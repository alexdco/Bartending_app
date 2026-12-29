import { useCallback, useEffect, useState } from "react";
import { BackHandler, StyleSheet, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { PanelHeader } from "@/components/panel-header";
import { SegmentedControl } from "@/components/segmented-control";
import { Spacing } from "@/constants/theme";
import { DrinkIdeasSection } from "@/drink-ideas/drink-ideas-section";
import { InventDrinkSection } from "@/drink-ideas/invent-drink-section";
import { useTheme } from "@/hooks/use-theme";
import { MyBarOverview } from "@/my-bar/my-bar-overview";
import { parseMyBarSection, parsePantryTab, type MyBarSection } from "@/navigation/my-bar-section";
import { PantrySection } from "@/pantry/pantry-section";
import { ShoppingListSection } from "@/shopping-list/shopping-list-section";

const TITLE_KEYS = {
  overview: "nav.myBar",
  ideas: "nav.drinkIdeas",
  invent: "myBar.invent",
  pantry: "nav.pantry",
  shopping: "nav.shoppingList",
} as const satisfies Record<MyBarSection, string>;

// Spec 0108 AC-1, AC-2: an overview of the home bar, with each part of it one
// tap away. The parts are sections of this tab, not stack screens, so the tab
// bar stays and any screen can open one with goToTab.
export default function MyBarScreen() {
  const theme = useTheme();
  const router = useRouter();
  const navigation = useNavigation();
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ section?: string; tab?: string }>();
  const section = parseMyBarSection(params.section);
  const pantryTab = parsePantryTab(params.tab);
  const inSection = section !== "overview";

  // A section mounts on its first visit and then stays, hidden, so it keeps
  // its scroll position and typed text the way a tab does.
  const [visited, setVisited] = useState<readonly MyBarSection[]>([section]);
  if (!visited.includes(section)) {
    setVisited([...visited, section]);
  }

  const showOverview = useCallback(
    () => router.setParams({ section: "overview", tab: undefined }),
    [router],
  );

  // AC-2: Android back leaves the section before it leaves the tab.
  useFocusEffect(
    useCallback(() => {
      if (!inSection) return undefined;
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        showOverview();
        return true;
      });
      return () => subscription.remove();
    }, [inSection, showOverview]),
  );

  // AC-2: pressing My bar while it is showing goes back to the overview.
  useEffect(
    () =>
      navigation.addListener("tabPress" as never, () => {
        if (navigation.isFocused()) showOverview();
      }),
    [navigation, showOverview],
  );

  const render = (id: MyBarSection) => {
    switch (id) {
      case "overview":
        return <MyBarOverview />;
      case "ideas":
        return <DrinkIdeasSection />;
      case "invent":
        return <InventDrinkSection />;
      case "pantry":
        return <PantrySection tab={pantryTab} />;
      case "shopping":
        return <ShoppingListSection />;
    }
  };

  return (
    <View style={[styles.fill, { backgroundColor: theme.bg }]}>
      <PanelHeader title={t(TITLE_KEYS[section])} onBack={inSection ? showOverview : undefined}>
        {section === "pantry" && (
          <View style={styles.tabs}>
            <SegmentedControl
              stretch
              label={t("nav.pantry")}
              options={[
                { value: "bottles", label: t("myBar.tabBottles") },
                { value: "gear", label: t("gear.title") },
                { value: "next", label: t("myBar.tabNext") },
              ]}
              value={pantryTab}
              onValueChange={(tab) => router.setParams({ tab })}
            />
          </View>
        )}
      </PanelHeader>
      {visited.map((id) => (
        <View key={id} style={id === section ? styles.fill : styles.hidden}>
          {render(id)}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  hidden: {
    display: "none",
  },
  tabs: {
    paddingHorizontal: Spacing.four,
  },
});
