import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Spacing } from "@/constants/theme";
import { Text } from "@/components/text";
import { FavoriteToggle } from "@/favorites/favorite-toggle";
import { useFavoriteRecipeIds } from "@/favorites/use-favorites";
import { useToggleFavorite } from "@/favorites/use-favorite-mutations";
import {
  missingIngredientParts,
  type MissingIngredient,
  recipeImageUrl,
  type RecipeGearLabels,
  type RecipeSearchResult,
} from "@bartendingapp/shared";
import { ArchImage } from "./arch-image";
import { alcoholicStatusLabel } from "./format";
import { useOpenRecipe } from "./use-open-recipe";

export interface RecipeCardProps {
  /** Spec 0075: the gear labels come only from search and drink ideas. */
  recipe: RecipeSearchResult & Partial<RecipeGearLabels>;
  /** The match's missing list; owned swaps read as "{missing} (you have {swap})" (spec 0111 AC-9). */
  missingIngredients?: readonly MissingIngredient[];
  /** Runs when the card is opened, before navigation (e.g. an analytics event). */
  onOpen?: () => void;
  /**
   * Spec 0097 AC-6, AC-9: the card stands for the drink's mocktail version:
   * a "Mocktail version" note, and opening it passes `mocktail=1`.
   */
  mocktailVersion?: boolean;
}

export function RecipeCard({
  recipe,
  missingIngredients,
  onOpen,
  mocktailVersion = false,
}: RecipeCardProps) {
  const { t } = useTranslation();
  const openRecipe = useOpenRecipe();
  const { data: favoriteIds } = useFavoriteRecipeIds();
  const { toggle, isPending } = useToggleFavorite();
  const isFavorited = favoriteIds?.includes(recipe.id) ?? false;

  // Spec 0111 AC-9: the whole line in one language, the cap counting ingredients.
  const missingText = (items: readonly MissingIngredient[]): string => {
    const { shown, remaining } = missingIngredientParts(items);
    const names = shown
      .map((part) =>
        part.ownedSwapName === null
          ? part.name
          : t("recipe.missingWithSwap", { missing: part.name, swap: part.ownedSwapName }),
      )
      .join(", ");
    return remaining === 0
      ? t("recipe.missingIngredients", { names })
      : t("recipe.missingIngredientsMore", { names, count: remaining });
  };

  const open = () => {
    onOpen?.();
    openRecipe(recipe.id, { mocktailVersion });
  };

  // Plain lines, never pills, so nothing on a card looks like a filter (spec
  // 0106 AC-5). "Cocktail" (alcoholic or optional) is the norm and goes unsaid here.
  const notes = [
    ...(mocktailVersion ? [t("mocktail.mocktailVersion")] : []),
    ...(!mocktailVersion && alcoholicStatusLabel(recipe.alcoholicStatus) !== "Cocktail"
      ? [alcoholicStatusLabel(recipe.alcoholicStatus)]
      : []),
    ...(recipe.missingTools ?? []).map((tool) => t(`gear.needs.${tool}`)),
    ...(recipe.missingGlassFamily ? [t(`gear.bestIn.${recipe.missingGlassFamily}`)] : []),
    ...(missingIngredients && missingIngredients.length > 0
      ? [missingText(missingIngredients)]
      : []),
  ];

  // Spec 0038 AC-10: the favorite toggle is a sibling of the card pressables,
  // never nested in one, so each is its own screen reader element. The photo
  // repeats the text's link, so screen readers skip it.
  return (
    <View style={styles.card}>
      <Pressable
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        onPress={open}
        style={pressedStyle}
      >
        <ArchImage uri={recipeImageUrl(recipe.imageUrl, "card")} style={styles.image} />
      </Pressable>
      <View style={styles.caption}>
        <Pressable
          onPress={open}
          accessibilityRole="button"
          // The label replaces the children for screen readers, so the notes
          // join it (spec 0097 AC-18).
          accessibilityLabel={[recipe.name, ...notes].join(", ")}
          style={(state) => [styles.text, pressedStyle(state)]}
        >
          <Text variant="subheading" numberOfLines={2}>
            {recipe.name}
          </Text>
          {notes.map((note) => (
            <Text key={note} variant="bodySmall" muted numberOfLines={2}>
              {note}
            </Text>
          ))}
        </Pressable>
        <View style={styles.toggle}>
          <FavoriteToggle
            plain
            recipeName={recipe.name}
            isFavorited={isFavorited}
            disabled={isPending}
            onToggle={() => toggle(recipe.id, isFavorited)}
          />
        </View>
      </View>
    </View>
  );
}

const pressedStyle = ({ pressed }: { readonly pressed: boolean }) => ({
  opacity: pressed ? 0.85 : 1,
});

const styles = StyleSheet.create({
  card: {
    flex: 1,
    gap: Spacing.one,
  },
  image: {
    width: "100%",
    aspectRatio: 4 / 5,
  },
  caption: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  text: {
    flex: 1,
    gap: Spacing.half,
    paddingTop: Spacing.two,
  },
  // Lines the glyph, not its 44 point target, up with the photo's edge.
  toggle: {
    marginRight: -Spacing.two,
  },
});
