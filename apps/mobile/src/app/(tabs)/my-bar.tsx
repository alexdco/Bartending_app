import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { PanelHeader } from "@/components/panel-header";
import { SegmentedControl } from "@/components/segmented-control";
import { Spacing } from "@/constants/theme";
import { DrinkIdeasSection } from "@/drink-ideas/drink-ideas-section";
import { useTheme } from "@/hooks/use-theme";
import { parseMyBarSection, type MyBarSection } from "@/navigation/my-bar-section";
import { PantrySection } from "@/pantry/pantry-section";
import { ShoppingListSection } from "@/shopping-list/shopping-list-section";

const SECTIONS: readonly { readonly id: MyBarSection; readonly Screen: () => React.ReactNode }[] = [
  { id: "ideas", Screen: DrinkIdeasSection },
  { id: "pantry", Screen: PantrySection },
  { id: "shopping", Screen: ShoppingListSection },
];

// Spec 0106 AC-4: drink ideas, pantry, and shopping list under one tab.
export default function MyBarScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ section?: string }>();
  const section = parseMyBarSection(params.section);

  // A section mounts on its first visit and then stays, hidden, so it keeps
  // its scroll position and typed text the way a tab does.
  const [visited, setVisited] = useState<readonly MyBarSection[]>([section]);
  if (!visited.includes(section)) {
    setVisited([...visited, section]);
  }

  return (
    <View style={[styles.fill, { backgroundColor: theme.bg }]}>
      <PanelHeader title={t("nav.myBar")}>
        <View style={styles.sections}>
          <SegmentedControl
            stretch
            label={t("nav.myBar")}
            options={[
              { value: "ideas", label: t("nav.drinkIdeas") },
              { value: "pantry", label: t("nav.pantry") },
              { value: "shopping", label: t("nav.shoppingList") },
            ]}
            value={section}
            onValueChange={(next) => router.setParams({ section: next })}
          />
        </View>
      </PanelHeader>
      {SECTIONS.filter(({ id }) => visited.includes(id)).map(({ id, Screen }) => (
        <View key={id} style={id === section ? styles.fill : styles.hidden}>
          <Screen />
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
  sections: {
    paddingHorizontal: Spacing.four,
  },
});
