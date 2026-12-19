import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { Card } from "@/components/card";
import { Chip } from "@/components/chip";
import { Text } from "@/components/text";
import { FavoriteToggle } from "@/favorites/favorite-toggle";
import { useFavoriteRecipeIds } from "@/favorites/use-favorites";
import { useToggleFavorite } from "@/favorites/use-favorite-mutations";
import {
  formatMissingIngredients,
  recipeImageUrl,
  type RecipeGearLabels,
  type RecipeSearchResult,
} from "@bartendingapp/shared";
import { alcoholicStatusLabel } from "./format";
import { RecipeImage } from "./recipe-image";

export interface RecipeCardProps {
  /** Spec 0075: the gear labels come only from search and drink ideas. */
  recipe: RecipeSearchResult & Partial<RecipeGearLabels>;
  missingIngredientNames?: string[];
  /** Runs when the card is opened, before navigation (e.g. an analytics event). */
  onOpen?: () => void;
  /**
   * Spec 0097 AC-6, AC-9: the card stands for the drink's mocktail version:
   * a "Mocktail version" badge, and opening it passes `mocktail=1`.
   */
  mocktailVersion?: boolean;
}

export function RecipeCard({
  recipe,
  missingIngredientNames,
  onOpen,
  mocktailVersion = false,
}: RecipeCardProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const theme = useTheme();
  const { data: favoriteIds } = useFavoriteRecipeIds();
  const { toggle, isPending } = useToggleFavorite();
  const isFavorited = favoriteIds?.includes(recipe.id) ?? false;

  // Spec 0038 AC-10: the favorite toggle is a sibling of the card pressable,
  // never nested in it, so each is its own screen reader element and touch
  // target; the toggle floats over the image corner.
  return (
    <View style={styles.pressable}>
      <Pressable
        onPress={() => {
          onOpen?.();
          router.push({
            pathname: "/recipe/[id]",
            params: mocktailVersion ? { id: recipe.id, mocktail: "1" } : { id: recipe.id },
          });
        }}
        accessibilityRole="button"
        // Spec 0097 AC-18: the label replaces the children for screen
        // readers, so the badge text joins it.
        accessibilityLabel={
          mocktailVersion ? `${recipe.name}, ${t("mocktail.mocktailVersion")}` : recipe.name
        }
        style={styles.pressable}
      >
        <Card style={styles.card}>
          <View style={styles.imageWrapper}>
            <RecipeImage uri={recipeImageUrl(recipe.imageUrl, "card")} style={styles.image} />
          </View>
          <Text variant="subheading" numberOfLines={1}>
            {recipe.name}
          </Text>
          <Chip>{alcoholicStatusLabel(recipe.alcoholicStatus)}</Chip>
          {mocktailVersion && (
            // Spec 0097 AC-18: real text, read with the card by screen readers.
            <View
              style={[
                styles.gearChip,
                { borderColor: theme.accent, backgroundColor: theme.surface },
              ]}
            >
              <Text variant="label" style={{ color: theme.accent }}>
                {t("mocktail.mocktailVersion")}
              </Text>
            </View>
          )}
          {recipe.missingTools && (
            // Spec 0075 AC-6, spec 0094 AC-7: one static text label (not a
            // toggle) per missing tool, in the function's order, so each
            // reads as a label and is never only color.
            <View style={styles.gearChips}>
              {recipe.missingTools.map((tool) => (
                <View
                  key={tool}
                  style={[
                    styles.gearChip,
                    { borderColor: theme.border, backgroundColor: theme.surface },
                  ]}
                >
                  <Text variant="label">{t(`gear.needs.${tool}`)}</Text>
                </View>
              ))}
            </View>
          )}
          {recipe.missingGlassFamily && (
            // Spec 0075 AC-6: the quieter glass note; glass never hides a drink.
            <Text variant="bodySmall" muted>
              {t(`gear.bestIn.${recipe.missingGlassFamily}`)}
            </Text>
          )}
          {missingIngredientNames && missingIngredientNames.length > 0 && (
            <Text variant="bodySmall" muted numberOfLines={1}>
              Missing: {formatMissingIngredients(missingIngredientNames)}
            </Text>
          )}
        </Card>
      </Pressable>
      <View style={styles.toggleOverlay}>
        <FavoriteToggle
          recipeName={recipe.name}
          isFavorited={isFavorited}
          disabled={isPending}
          onToggle={() => toggle(recipe.id, isFavorited)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pressable: {
    flex: 1,
  },
  card: {
    gap: Spacing.two,
  },
  gearChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.one,
  },
  gearChip: {
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: Radii.full,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
  imageWrapper: {
    width: "100%",
    aspectRatio: 1,
  },
  image: {
    width: "100%",
    aspectRatio: 1,
  },
  // Card padding (Spacing.four) plus the old inset over the image (Spacing.two).
  toggleOverlay: {
    position: "absolute",
    top: Spacing.five,
    right: Spacing.five,
  },
});
