import type { ReactNode } from "react";
import { SymbolView } from "expo-symbols";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useDrinkFilter, useMocktailsOnly } from "@/mocktails/mocktails-context";
import { goToTab } from "@/navigation/go-to-tab";

function MenuLink({
  children,
  onPress,
}: {
  readonly children: ReactNode;
  readonly onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      style={(state) => [
        styles.row,
        { borderColor: theme.borderSubtle, opacity: state.pressed ? 0.7 : 1 },
      ]}
    >
      <Text variant="heading" style={styles.label}>
        {children}
      </Text>
      <SymbolView
        name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
        size={24}
        tintColor={theme.accentSoft}
      />
    </Pressable>
  );
}

// The adult "Mocktails only" toggle: on, every recipe list shows only mocktail
// safe recipes. Hidden in the under age mocktails only mode, which is always
// filtered and shows the plain badge instead (spec 0063 AC-3, AC-15). The age
// gate covers the app until the age is confirmed, so outside that mode this is
// only reachable by adults.
function MocktailsRow() {
  const { t } = useTranslation();
  const theme = useTheme();
  const mocktailsMode = useMocktailsOnly();
  const { drinkFilter, setDrinkFilter } = useDrinkFilter();

  if (mocktailsMode || drinkFilter === null) return null;

  return (
    <View style={[styles.row, { borderColor: theme.borderSubtle }]}>
      <Text variant="heading" style={styles.label}>
        {t("mocktails.toggle")}
      </Text>
      <Switch
        accessibilityLabel={t("mocktails.toggle")}
        value={drinkFilter === "mocktails"}
        onValueChange={(on) => setDrinkFilter(on ? "mocktails" : "all")}
        trackColor={{ false: theme.surfaceSelected, true: theme.accent }}
        thumbColor={drinkFilter === "mocktails" ? theme.accentText : theme.border}
      />
    </View>
  );
}

/** Spec 0106 AC-6: the ways into the app, listed like a menu. */
export function HomeMenu() {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <View style={styles.menu}>
      <Text variant="display" accessibilityRole="header">
        {t("home.heroTitle")}
      </Text>
      <View>
        <MenuLink onPress={() => goToTab({ pathname: "/my-bar", params: { section: "ideas" } })}>
          {t("home.canMakeNow")}
        </MenuLink>
        <MenuLink onPress={() => router.push("/popular")}>{t("home.popularByRegion")}</MenuLink>
        <MocktailsRow />
        <MenuLink onPress={() => router.push("/learn")}>{t("home.learnTitle")}</MenuLink>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  menu: {
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
  },
  row: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.three,
    borderBottomWidth: 1,
    paddingVertical: Spacing.two,
  },
  label: {
    flexShrink: 1,
  },
});
