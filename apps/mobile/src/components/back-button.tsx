import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import { dismissToTab } from "@/navigation/go-to-tab";

const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };

// Back when there is a screen behind this one, else home, so Back never
// dead ends on a deep link (spec 0038 AC-8). With nothing behind, this is a
// lone stack screen: dismissToTab replaces it with the tabs, where goToTab
// would navigate and put the tabs on top of it (spec 0102 AC-9).
export function goBackOrHome(): void {
  if (router.canGoBack()) {
    router.back();
  } else {
    dismissToTab("/");
  }
}

/** Goes back, or does `onPress` where back means something else on this screen. */
export function BackButton({ onPress = goBackOrHome }: { readonly onPress?: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("common.back")}
      hitSlop={HIT_SLOP}
      style={styles.touchTarget}
      onPress={onPress}
    >
      <SymbolView
        name={{ ios: "chevron.left", android: "arrow_back", web: "arrow_back" }}
        size={22}
        tintColor={theme.text}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  touchTarget: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
