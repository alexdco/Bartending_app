import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useRecipeVersionSelection } from "./recipe-version-context";

/**
 * Spec 0083 AC-6, AC-23: "Original" then each version, oldest first, as a
 * labelled tab list (matching web's version-switcher.tsx). Nothing shows
 * while loading or with no versions; a failed load shows a quiet message with
 * Retry in its place.
 */
export function VersionSwitcher({ recipeName }: { recipeName: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const state = useRecipeVersionSelection();

  if (!state || state.status === "loading") {
    return null;
  }
  if (state.status === "error") {
    return (
      <View style={styles.errorRow}>
        <Text variant="bodySmall" muted>
          {t("recipeVersion.loadError")}
        </Text>
        <Button variant="secondary" onPress={state.retry}>
          {t("recipeVersion.retry")}
        </Button>
      </View>
    );
  }
  if (state.versions.length === 0) {
    return null;
  }

  const options = [
    { id: null, label: t("recipeVersion.original") },
    ...state.versions.map((version) => ({ id: version.id, label: version.name })),
  ];
  const selectedId = state.selected?.id ?? null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      accessibilityLabel={t("recipeVersion.switcherLabel", { recipe: recipeName })}
      contentContainerStyle={styles.tabs}
    >
      {options.map((option) => {
        const selected = option.id === selectedId;
        return (
          <Pressable
            key={option.id ?? "original"}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => state.select(option.id)}
            style={[
              styles.tab,
              selected
                ? { backgroundColor: theme.accent, borderColor: theme.accent }
                : { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            {/* Plain text only (AC-3). */}
            <Text
              variant="label"
              numberOfLines={1}
              style={{ color: selected ? theme.accentText : theme.text }}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  tabs: {
    gap: Spacing.one,
  },
  tab: {
    maxWidth: 240,
    minHeight: 44,
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: Radii.full,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
});
