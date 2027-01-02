// Spec 0114 AC-7, AC-12: while offline, Home opens with the banner and the
// recipes that can be read with no signal. Hidden online.
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";

import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { RecipeImage } from "@/recipes/recipe-image";
import { useOpenRecipe } from "@/recipes/use-open-recipe";
import { OfflineBanner } from "./offline-banner";
import { useIsOnline } from "./online-status";
import { useSavedRecipes } from "./use-saved-recipes";

export function SavedForOfflineSection() {
  const online = useIsOnline();
  if (online) return null;
  return <SavedForOfflineContent />;
}

function SavedForOfflineContent() {
  const { t } = useTranslation();
  const theme = useTheme();
  const openRecipe = useOpenRecipe();
  const saved = useSavedRecipes();

  return (
    <View style={styles.container}>
      <OfflineBanner />
      <Text variant="heading" accessibilityRole="header">
        {t("offline.savedHeading")}
      </Text>
      {/* Waits for the keep set snapshot before it orders anything. */}
      {saved !== null &&
        (saved.length === 0 ? (
          <Text variant="body" muted>
            {t("offline.savedEmpty")}
          </Text>
        ) : (
          <View style={styles.list}>
            {saved.map((recipe) => (
              <Pressable
                key={recipe.id}
                accessibilityRole="link"
                accessibilityLabel={recipe.name}
                onPress={() => openRecipe(recipe.id)}
                style={(state) => [
                  styles.row,
                  { borderColor: theme.borderSubtle, opacity: state.pressed ? 0.85 : 1 },
                ]}
              >
                <RecipeImage uri={recipe.imageUrl} style={styles.thumb} />
                <Text variant="body" numberOfLines={2} style={styles.name}>
                  {recipe.name}
                </Text>
              </Pressable>
            ))}
          </View>
        ))}
    </View>
  );
}

const THUMB = 56;

const styles = StyleSheet.create({
  container: {
    marginHorizontal: Spacing.four,
    gap: Spacing.three,
  },
  list: {
    gap: Spacing.two,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
  },
  name: {
    flex: 1,
  },
});
