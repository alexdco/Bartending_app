import { useRouter } from "expo-router";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { useProfile } from "@/auth/use-preferences";
import { useSession } from "@/auth/use-session";
import { PanelHeader } from "@/components/panel-header";
import { useTabBarSpace } from "@/components/tab-bar-space";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useMocktailsOnly } from "@/mocktails/mocktails-context";
import { goToTab } from "@/navigation/go-to-tab";
import { AccountCard } from "./account-card";
import { menuGroups, type MenuGroupId, type MenuItemId } from "./menu-groups";

const GROUP_TITLE_KEYS = {
  plan: "menuTab.plan",
  discover: "menuTab.discover",
  create: "menuTab.create",
} as const satisfies Record<MenuGroupId, string>;

interface MenuItem {
  readonly labelKey: string;
  readonly icon: SymbolViewProps["name"];
}

const ITEMS: Readonly<Record<MenuItemId, MenuItem>> = {
  party: {
    labelKey: "party.title",
    icon: { ios: "party.popper", android: "celebration", web: "celebration" },
  },
  // Spec 0113 AC-1.
  batch: {
    labelKey: "batchCalculator.title",
    icon: { ios: "flask", android: "science", web: "science" },
  },
  shopping: {
    labelKey: "nav.shoppingList",
    icon: { ios: "checklist", android: "checklist", web: "checklist" },
  },
  scan: {
    labelKey: "pantry.scan.button",
    icon: { ios: "camera.viewfinder", android: "photo_camera", web: "photo_camera" },
  },
  starterKit: {
    labelKey: "myBar.starterKit",
    icon: { ios: "shippingbox", android: "package_2", web: "package_2" },
  },
  popular: {
    labelKey: "home.popularByRegion",
    icon: { ios: "globe", android: "public", web: "public" },
  },
  taste: {
    labelKey: "menu.tasteProfile",
    icon: { ios: "slider.horizontal.3", android: "tune", web: "tune" },
  },
  learn: {
    labelKey: "home.learnTitle",
    icon: { ios: "book", android: "menu_book", web: "menu_book" },
  },
  quizzes: {
    labelKey: "nav.quizzes",
    icon: { ios: "questionmark.circle", android: "quiz", web: "quiz" },
  },
  invent: {
    labelKey: "myBar.invent",
    icon: { ios: "sparkles", android: "auto_awesome", web: "auto_awesome" },
  },
  myRecipes: {
    labelKey: "menu.myRecipes",
    icon: { ios: "pencil", android: "edit", web: "edit" },
  },
  submit: {
    labelKey: "menu.submitRecipe",
    icon: { ios: "plus", android: "add", web: "add" },
  },
  service: {
    labelKey: "nav.service",
    icon: { ios: "bell", android: "room_service", web: "room_service" },
  },
};

/** Spec 0108 AC-4: every feature that is not a tab of its own, in one place. */
export function MenuScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const tabBarSpace = useTabBarSpace();
  const mocktailsOnly = useMocktailsOnly();
  const { isLinked } = useSession();
  const { data: profile } = useProfile();
  const bartender = isLinked && (profile?.bartenderModeEnabled ?? true);

  const open: Readonly<Record<MenuItemId, () => void>> = {
    party: () => router.push("/party"),
    batch: () => router.push("/batch"),
    shopping: () => goToTab({ pathname: "/my-bar", params: { section: "shopping" } }),
    scan: () => router.push("/pantry-scan"),
    starterKit: () => router.push("/starter-kit"),
    popular: () => router.push("/popular"),
    taste: () => router.push("/taste-profile"),
    learn: () => router.push("/learn"),
    quizzes: () => router.push("/quizzes"),
    invent: () => goToTab({ pathname: "/my-bar", params: { section: "invent" } }),
    myRecipes: () => router.push("/my-recipes"),
    submit: () => router.push("/my-recipes/new"),
    service: () => router.push("/service"),
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      {/* Mocktails only mode keeps the visitor a guest (spec 0063 AC-11, AC-12). */}
      <PanelHeader title={t("nav.menu")}>{!mocktailsOnly && <AccountCard />}</PanelHeader>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: tabBarSpace }]}>
        {menuGroups({ mocktailsOnly, bartender }).map((group) => (
          <View key={group.id} style={styles.group}>
            <Text variant="subheading" accessibilityRole="header">
              {t(GROUP_TITLE_KEYS[group.id])}
            </Text>
            <View style={styles.items}>
              {group.items.map((id) => (
                <Pressable
                  key={id}
                  accessibilityRole="link"
                  accessibilityLabel={t(ITEMS[id].labelKey)}
                  onPress={open[id]}
                  style={(state) => [
                    styles.item,
                    { backgroundColor: theme.surfaceControl, opacity: state.pressed ? 0.7 : 1 },
                  ]}
                >
                  <SymbolView name={ITEMS[id].icon} size={22} tintColor={theme.accentSoft} />
                  <Text variant="bodySmall" style={styles.itemLabel}>
                    {t(ITEMS[id].labelKey)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    gap: Spacing.four,
    padding: Spacing.four,
  },
  group: {
    gap: Spacing.two,
  },
  items: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  // Two to a row: the basis is under half so the gap fits, and grow evens it out.
  item: {
    flexBasis: "45%",
    flexGrow: 1,
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    borderRadius: Radii.large,
    // Under Spacing.three, so a long single word still fits a 360 point phone.
    paddingHorizontal: 12,
    paddingVertical: Spacing.two,
  },
  itemLabel: {
    flex: 1,
    fontWeight: "600",
  },
});
