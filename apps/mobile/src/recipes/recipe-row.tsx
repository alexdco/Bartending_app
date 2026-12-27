import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  recipeImageUrl,
  type RecipeGearLabels,
  type RecipeSearchResult,
} from "@bartendingapp/shared";

import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { FavoriteToggle } from "@/favorites/favorite-toggle";
import { useFavoriteRecipeIds } from "@/favorites/use-favorites";
import { useToggleFavorite } from "@/favorites/use-favorite-mutations";
import { useTheme } from "@/hooks/use-theme";
import { ArchImage } from "./arch-image";
import { alcoholicStatusLabel } from "./format";
import { useOpenRecipe } from "./use-open-recipe";

/**
 * One drink per line, the way a cocktail menu lists them (spec 0106 AC-7):
 * the search results. The notes are plain text, so nothing here looks like a
 * filter. The heart is a sibling of the row, never nested (spec 0038 AC-10).
 */
export function RecipeRow({
  recipe,
  mocktailVersion = false,
}: {
  readonly recipe: RecipeSearchResult & Partial<RecipeGearLabels>;
  /** Spec 0097 AC-6: the row stands for the drink's mocktail version. */
  readonly mocktailVersion?: boolean;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const openRecipe = useOpenRecipe();
  const { data: favoriteIds } = useFavoriteRecipeIds();
  const { toggle, isPending } = useToggleFavorite();
  const isFavorited = favoriteIds?.includes(recipe.id) ?? false;

  const status = mocktailVersion
    ? t("mocktail.mocktailVersion")
    : alcoholicStatusLabel(recipe.alcoholicStatus);
  const tools = (recipe.missingTools ?? []).map((tool) => t(`gear.needs.${tool}`));
  const glass = recipe.missingGlassFamily ? [t(`gear.bestIn.${recipe.missingGlassFamily}`)] : [];
  const notes = [[status, ...tools].join(" · "), ...glass];

  return (
    <View style={[styles.row, { borderColor: theme.borderSubtle }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[recipe.name, ...notes].join(", ")}
        onPress={() => openRecipe(recipe.id, { mocktailVersion })}
        style={(state) => [styles.link, { opacity: state.pressed ? 0.85 : 1 }]}
      >
        <ArchImage uri={recipeImageUrl(recipe.imageUrl, "card")} style={styles.image} />
        <View style={styles.text}>
          <Text variant="heading" numberOfLines={2}>
            {recipe.name}
          </Text>
          {notes.map((note) => (
            <Text key={note} variant="bodySmall" muted>
              {note}
            </Text>
          ))}
        </View>
      </Pressable>
      <FavoriteToggle
        plain
        recipeName={recipe.name}
        isFavorited={isFavorited}
        disabled={isPending}
        onToggle={() => toggle(recipe.id, isFavorited)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    borderBottomWidth: 1,
    paddingVertical: Spacing.three,
  },
  link: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
  },
  image: {
    width: 76,
    height: 96,
  },
  text: {
    flex: 1,
    gap: Spacing.one,
  },
});
