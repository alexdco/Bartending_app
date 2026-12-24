import { SymbolView } from "expo-symbols";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet } from "react-native";

import { goBackOrHome } from "@/components/back-button";
import { useTheme } from "@/hooks/use-theme";

const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };

// Spec 0104 AC-3: the close X on a capture modal, in the spot and size of the
// back chevron it replaces. It closes like Back (home when nothing is
// beneath); the screen's close guard decides whether that close goes ahead.
export function CloseButton() {
  const theme = useTheme();
  const { t } = useTranslation();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("common.close")}
      hitSlop={HIT_SLOP}
      style={styles.touchTarget}
      onPress={goBackOrHome}
    >
      <SymbolView
        name={{ ios: "xmark", android: "close", web: "close" }}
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
