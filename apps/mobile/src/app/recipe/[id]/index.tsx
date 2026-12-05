import { useEffect } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView, SafeAreaView, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { CommentSection } from "@/comments/comment-section";
import { FlavorProfileSection } from "@/recipes/flavor-profile-section";
import { RecipeDetailHeader } from "@/recipes/recipe-detail-header";
import { RecipeMeasures } from "@/recipes/recipe-measures";
import { RecipeNotesSections } from "@/recipes/recipe-notes-sections";
import { RecipeJournalPanel } from "@/recipe-journal/recipe-journal-panel";
import { AllergenSection } from "@/recipes/allergen-section";
import { MocktailInstructionsNote } from "@/recipes/mocktail-controls";
import { isMocktailParam, MocktailProvider } from "@/recipes/mocktail-provider";
import { useRecipeDetail } from "@/recipes/use-recipe-detail";
import { useRecipeRedirect } from "@/recipes/use-recipe-redirect";
import { RecommendationsSection } from "@/recipe-recommendations/recommendations-section";
import { SimilarRecipesSection } from "@/recipe-recommendations/similar-recipes-section";
import { useMocktailsOnly } from "@/mocktails/mocktails-context";
import { MocktailsUnavailable } from "@/mocktails/mocktails-unavailable";
import { AddToParty } from "@/party/add-to-party";

export default function RecipeDetailScreen() {
  const { id, mocktail } = useLocalSearchParams<{ id: string; mocktail?: string | string[] }>();
  const keepMocktail = isMocktailParam(mocktail);
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const mocktailsOnly = useMocktailsOnly();
  const { data: recipe, error, isPending, refetch } = useRecipeDetail(id);
  // A hidden duplicate opens its kept recipe instead (spec 0036, AC-2). One
  // hop: the target is live, so its own lookup never redirects again.
  const redirect = useRecipeRedirect(id, recipe === null);
  const redirectTarget = redirect.data ?? null;

  useEffect(() => {
    if (redirectTarget) {
      // Spec 0076 AC-2: the redirect keeps `mocktail=1` and nothing else.
      router.replace({
        pathname: "/recipe/[id]",
        params: keepMocktail ? { id: redirectTarget, mocktail: "1" } : { id: redirectTarget },
      });
    }
  }, [redirectTarget, router, keepMocktail]);

  if (isPending || (recipe === null && (redirect.isPending || redirectTarget))) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
        <BackButton />
        <View style={styles.centered}>
          <Spinner label="Loading recipe" />
        </View>
      </SafeAreaView>
    );
  }

  if (error || redirect.error) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
        <BackButton />
        <View style={styles.centered}>
          <EmptyState
            title="Something went wrong"
            description="We couldn't load this recipe. Check your connection and try again."
            action={<Button onPress={() => (error ? refetch() : redirect.refetch())}>Retry</Button>}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (!recipe) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
        <BackButton />
        <View style={styles.centered}>
          <EmptyState title="Recipe not found" description="This recipe may have been removed." />
        </View>
      </SafeAreaView>
    );
  }

  // Until here only the loading state has rendered, so a recipe that is not
  // mocktail safe never shows any of its content in the mode (spec 0063 AC-6).
  if (mocktailsOnly && !recipe.mocktailSafe) {
    return <MocktailsUnavailable />;
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      {/* Spec 0076: keyed by recipe id, so the mocktail state and picks never carry over to another recipe. */}
      <MocktailProvider
        key={recipe.id}
        recipeId={recipe.id}
        mocktailSafe={recipe.mocktailSafe}
        ingredients={recipe.ingredients}
      >
        <ScrollView contentContainerStyle={styles.content}>
          <BackButton />
          <RecipeDetailHeader recipe={recipe} />

          {/* Spec 0072 AC-4. */}
          <AddToParty recipeId={recipe.id} />

          <FlavorProfileSection flavors={recipe.flavorProfile} />

          <RecipeMeasures
            key={recipe.id}
            recipeId={recipe.id}
            method={recipe.method}
            ingredients={recipe.ingredients}
          />

          <View style={styles.section}>
            <Text variant="heading" accessibilityRole="header">
              {t("recipe.instructions")}
            </Text>
            <MocktailInstructionsNote />
            <Text variant="body">{recipe.instructions}</Text>
          </View>

          {/* Spec 0079: private notes and made it log. */}
          <RecipeJournalPanel recipeId={recipe.id} drinkName={recipe.name} />

          <RecipeNotesSections recipe={recipe} />

          <AllergenSection ingredients={recipe.ingredients} />

          {/* Spec 0081 AC-17: similar drinks, directly above "You may also like". */}
          <SimilarRecipesSection recipeId={recipe.id} />

          <RecommendationsSection recipeId={recipe.id} />

          <CommentSection recipeId={recipe.id} />
        </ScrollView>
      </MocktailProvider>
    </SafeAreaView>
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
  section: {
    gap: Spacing.two,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
