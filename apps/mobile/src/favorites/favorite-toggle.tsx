import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text } from "react-native";

import { useTheme } from "@/hooks/use-theme";

export interface FavoriteToggleProps {
  /** Names the control: "Favorite {name}" (spec 0038 AC-10). */
  recipeName: string;
  isFavorited: boolean;
  onToggle: () => void;
  disabled?: boolean;
  /** Spec 0114 AC-9: replaces the accessible name while the control can't be used offline. */
  unavailableLabel?: string;
  /** No disc behind the heart: for a heart beside text, not over a photo. */
  plain?: boolean;
}

export function FavoriteToggle({
  recipeName,
  isFavorited,
  onToggle,
  disabled,
  unavailableLabel,
  plain = false,
}: FavoriteToggleProps) {
  const theme = useTheme();
  const { t } = useTranslation();

  return (
    <Pressable
      accessibilityRole="togglebutton"
      // Fixed name; the on/off state lives only in checked (spec 0038 AC-10).
      accessibilityState={{ checked: isFavorited, disabled }}
      accessibilityLabel={unavailableLabel ?? t("favorites.toggleLabel", { name: recipeName })}
      disabled={disabled}
      hitSlop={8}
      onPress={onToggle}
      style={(state) => [
        styles.base,
        {
          backgroundColor: plain ? "transparent" : theme.surface,
          opacity: disabled ? 0.5 : state.pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text
        style={[
          styles.glyph,
          plain && styles.plainGlyph,
          { color: isFavorited ? theme.danger : theme.text },
        ]}
      >
        {isFavorited ? "♥" : "♡"}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  glyph: {
    fontSize: 20,
  },
  plainGlyph: {
    fontSize: 26,
    lineHeight: 30,
  },
});
