import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { RecipeCard } from "@/recipes/recipe-card";
import { useSimilarRecipes } from "./use-similar-recipes";

/**
 * Spec 0081 AC-17: up to 6 similar drinks, directly above "You may also
 * like". No See more. Not rendered when there are no rows; a retryable error
 * on a real fetch failure.
 */
export function SimilarRecipesSection({ recipeId }: { recipeId: string }) {
  const { t } = useTranslation();
  const { data, error, isPending, refetch, hasTasteProfile } = useSimilarRecipes(recipeId);

  if (!error && !isPending && data.length === 0) return null;

  return (
    <View style={styles.section}>
      <View>
        <Text variant="heading" accessibilityRole="header">
          {t("similarDrinks.title")}
        </Text>
        <Text variant="body" muted>
          {hasTasteProfile ? t("similarDrinks.subtitleTuned") : t("similarDrinks.subtitle")}
        </Text>
      </View>

      {error ? (
        <EmptyState
          title={t("common.somethingWentWrong")}
          description={t("similarDrinks.loadError")}
          action={<Button onPress={() => refetch()}>{t("common.retry")}</Button>}
        />
      ) : isPending ? (
        <View style={styles.centered}>
          <Spinner label={t("similarDrinks.loading")} />
        </View>
      ) : (
        <View style={styles.grid}>
          {data.map((recipe) => (
            <View key={recipe.id} style={styles.gridItem}>
              <RecipeCard
                recipe={{
                  id: recipe.id,
                  name: recipe.name,
                  baseName: recipe.baseName,
                  imageUrl: recipe.imageUrl,
                  alcoholicStatus: recipe.alcoholicStatus,
                }}
              />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.two,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.three,
  },
  gridItem: {
    width: "47%",
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.four,
  },
});
