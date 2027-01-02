import { useEffect } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { parseVersionQuery } from "@bartendingapp/shared";
import { CommentSection } from "@/comments/comment-section";
import { FlavorProfileSection } from "@/recipes/flavor-profile-section";
import { RecipeDetailHeader } from "@/recipes/recipe-detail-header";
import { RecipeInstructions, RecipeMeasures } from "@/recipes/recipe-measures";
import { RecipeNotesSections } from "@/recipes/recipe-notes-sections";
import { RecipeJournalPanel } from "@/recipe-journal/recipe-journal-panel";
import { AllergenSection } from "@/recipes/allergen-section";
import { FoodPairingsSection } from "@/recipes/food-pairings-section";
import { HomeSwapAnalyticsProvider } from "@/recipes/home-swap-analytics";
import { isMocktailParam, MocktailProvider } from "@/recipes/mocktail-provider";
import { useRecipeDetailRead } from "@/recipes/use-recipe-detail";
import { useRecipeRedirect } from "@/recipes/use-recipe-redirect";
import { RecommendationsSection } from "@/recipe-recommendations/recommendations-section";
import { SimilarRecipesSection } from "@/recipe-recommendations/similar-recipes-section";
import { useMocktailsOnly } from "@/mocktails/mocktails-context";
import { MocktailsUnavailable } from "@/mocktails/mocktails-unavailable";
import { AddToParty } from "@/party/add-to-party";
import { OfflineBanner } from "@/offline/offline-banner";
import { LiveSection } from "@/offline/live-section";
import { OfflineNotAvailable } from "@/offline/offline-not-available";
import { useOfflineRecipeOpened } from "@/offline/use-offline-recipe-opened";
import { RecipeVersionProvider } from "@/recipe-versions/recipe-version-context";

// Spec 0111 AC-11: the swap analytics state sits above the loading branch, so
// a locale change (a refetch that remounts the list) never sends again.
// Keyed by the route id: another recipe starts fresh.
export default function RecipeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <HomeSwapAnalyticsProvider key={id}>
      <RecipeDetailContent />
    </HomeSwapAnalyticsProvider>
  );
}

function RecipeDetailContent() {
  const { id, mocktail, version } = useLocalSearchParams<{
    id: string;
    mocktail?: string | string[];
    version?: string | string[];
  }>();
  const keepMocktail = isMocktailParam(mocktail);
  const theme = useTheme();
  const router = useRouter();
  const mocktailsOnly = useMocktailsOnly();
  const {
    data: recipe,
    error,
    isPending,
    refetch,
    online,
    localeFallback,
    unavailableOffline,
  } = useRecipeDetailRead(id);
  // Spec 0114 AC-15. The route id keys this screen, so each open decides once.
  useOfflineRecipeOpened({ recipeId: id, hasRecipe: Boolean(recipe), online, localeFallback });
  // A hidden duplicate opens its kept recipe instead (spec 0036, AC-2). One
  // hop: the target is live, so its own lookup never redirects again.
  // Offline the lookup can't run, so a null recipe is not available (spec 0114 AC-10).
  const redirect = useRecipeRedirect(id, recipe === null && online);
  const redirectTarget = redirect.data ?? null;

  useEffect(() => {
    if (redirectTarget) {
      // Spec 0076 AC-2, spec 0083 AC-6: the redirect keeps `mocktail=1` and
      // `version`, and nothing else.
      const keepVersion = parseVersionQuery(version);
      router.replace({
        pathname: "/recipe/[id]",
        params: {
          id: redirectTarget,
          ...(keepMocktail ? { mocktail: "1" } : {}),
          ...(keepVersion ? { version: keepVersion } : {}),
        },
      });
    }
  }, [redirectTarget, router, keepMocktail, version]);

  // Spec 0114 AC-10: offline with no saved copy, never a spinner.
  if (unavailableOffline) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
        <BackButton />
        <OfflineNotAvailable />
      </SafeAreaView>
    );
  }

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

  // Spec 0114 AC-3: a recipe already held (on screen, or restored from the
  // offline cache) wins over a failed refetch, so the error state shows only
  // when there is no recipe data at all.
  if ((error && recipe === undefined) || redirect.error) {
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
        {/* Spec 0083: inside the mocktail state, so a selected version can turn it off. */}
        <RecipeVersionProvider recipeId={recipe.id} ingredients={recipe.ingredients}>
          <ScrollView contentContainerStyle={styles.content}>
            <BackButton />
            {/* Spec 0114 AC-7. */}
            <OfflineBanner />
            <RecipeDetailHeader recipe={recipe} />

            {/* Spec 0072 AC-4. Spec 0114 AC-8: hidden offline, with the other live sections. */}
            {online && <AddToParty recipeId={recipe.id} />}

            <FlavorProfileSection flavors={recipe.flavorProfile} />

            <RecipeMeasures
              key={recipe.id}
              recipeId={recipe.id}
              recipeName={recipe.name}
              method={recipe.method}
              ingredients={recipe.ingredients}
              guidedRecipe={recipe}
              alcoholFree={recipe.alcoholicStatus === "non_alcoholic"}
            />

            <RecipeInstructions
              instructions={recipe.instructions}
              instructionsLocale={recipe.instructionsLocale}
            />

            {/* Spec 0079: private notes and made it log. Spec 0114 AC-8: hidden
                offline, kept mounted so a typed note survives a signal drop. */}
            <LiveSection online={online}>
              <RecipeJournalPanel recipeId={recipe.id} drinkName={recipe.name} />
            </LiveSection>

            <RecipeNotesSections recipe={recipe} />

            {/* Spec 0085: after the Presentation tip, before allergens. */}
            <FoodPairingsSection recipe={recipe} />

            <AllergenSection ingredients={recipe.ingredients} />

            {/* Spec 0081 AC-17: similar drinks, directly above "You may also like". */}
            {online && (
              <>
                <SimilarRecipesSection recipeId={recipe.id} />

                <RecommendationsSection recipeId={recipe.id} />
              </>
            )}

            {/* Kept mounted offline so a comment draft and picked photos survive. */}
            <LiveSection online={online}>
              <CommentSection recipeId={recipe.id} />
            </LiveSection>
          </ScrollView>
        </RecipeVersionProvider>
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
