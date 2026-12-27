import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text as RNText, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { useTabBarSpace } from "@/components/tab-bar-space";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { RecipeCard } from "@/recipes/recipe-card";
import { usePantry } from "@/pantry/use-pantry";
import {
  buildDrinkIdeaGeneratedEvent,
  drinkIdeaLimitMessage,
  GenerateDrinkIdeaError,
  type Locale,
} from "@bartendingapp/shared";
import { useActiveLocale } from "@/i18n";
import { track } from "@/analytics/posthog-client";
import { useDrinkIdeas, useDrinkIdeasGearEmpty } from "@/drink-ideas/use-drink-ideas";
import { GearEmptyState } from "@/pantry/gear-empty-state";
import { GearFilterChip } from "@/pantry/gear-filter-chip";
import { useGenerateDrinkIdea } from "@/drink-ideas/use-generate-drink-idea";
import { GeneratedRecipeCard } from "@/drink-ideas/generated-recipe-card";
import { useMocktailsOnly } from "@/mocktails/mocktails-context";
import { openDrinkIdea } from "@/drink-ideas/drink-idea-opened";
import { goToTab } from "@/navigation/go-to-tab";

const MIN_PANTRY_INGREDIENTS_FOR_GENERATION = 2;

function generateErrorMessage(reason: GenerateDrinkIdeaError["reason"], resetsAt?: string): string {
  switch (reason) {
    case "no_session":
      return "We couldn't verify your session. Check your connection and try again.";
    case "quota_exceeded":
      return resetsAt
        ? `You've reached today's generation limit. Try again after ${new Date(resetsAt).toLocaleString()}.`
        : "You've reached today's generation limit. Try again tomorrow.";
    case "pantry_too_small":
      return "Add a couple more pantry ingredients to generate an idea.";
    default:
      return "We couldn't generate a drink idea. Try again.";
  }
}

// This screen has no translation support yet (feature 41), so its copy stays
// English; the reset time still follows the app's locale (spec 0034 AC-6).
const SCREEN_COPY_LOCALE: Locale = "en";

function generateErrorDescription(
  error: unknown,
  formatLocale: Locale,
  onSignIn: () => void,
  mocktailsOnly: boolean,
): ReactNode {
  if (!(error instanceof GenerateDrinkIdeaError)) {
    return generateErrorMessage("generation_failed");
  }

  const limitMessage =
    error.reason === "quota_exceeded"
      ? drinkIdeaLimitMessage(
          // Spec 0063 AC-12: the visitor stays a guest in mocktails only mode,
          // so the copy without the sign in offer is chosen.
          mocktailsOnly
            ? { resetsAt: error.resetsAt, limitReason: error.limitReason, signInHelps: false }
            : error,
          { copyLocale: SCREEN_COPY_LOCALE, formatLocale },
        )
      : null;

  if (!limitMessage) {
    return generateErrorMessage(error.reason, error.resetsAt);
  }

  return (
    <>
      {limitMessage.before}
      {limitMessage.signInText && (
        <RNText accessibilityRole="link" onPress={onSignIn} style={styles.inlineLink}>
          {limitMessage.signInText}
        </RNText>
      )}
      {limitMessage.after}
    </>
  );
}

/** The Drink ideas section of My bar (spec 0106 AC-4). */
export function DrinkIdeasSection() {
  const tabBarSpace = useTabBarSpace();
  const router = useRouter();
  const mocktailsOnly = useMocktailsOnly();

  const { t } = useTranslation();
  const pantry = usePantry();
  const pantryItems = pantry.data;
  const pantryIsEmpty = pantry.isSuccess && pantry.data.length === 0;
  const { data, error, isPending, isFetchingNextPage, hasNextPage, fetchNextPage, refetch } =
    useDrinkIdeas({ enabled: pantry.isSuccess && pantry.data.length > 0 });
  const generateDrinkIdea = useGenerateDrinkIdea();
  const locale = useActiveLocale();

  const matches = useMemo(() => data?.pages.flat() ?? [], [data]);
  const canMakeNow = useMemo(() => matches.filter((match) => match.missingRatio === 0), [matches]);
  const almostThere = useMemo(() => matches.filter((match) => match.missingRatio > 0), [matches]);
  // Spec 0075 AC-11: an empty page 1 with the gear filter on.
  const gearEmpty = useDrinkIdeasGearEmpty(!isPending && !error && matches.length === 0);
  const canGenerate = (pantryItems?.length ?? 0) >= MIN_PANTRY_INGREDIENTS_FOR_GENERATION;

  const firstPage = data?.pages[0];
  const firedMatchedRef = useRef(false);

  useEffect(() => {
    if (!firstPage || firstPage.length === 0 || firedMatchedRef.current) {
      return;
    }

    firedMatchedRef.current = true;
    const event = buildDrinkIdeaGeneratedEvent({
      source: "matched",
      pantry_size: pantryItems?.length ?? 0,
      match_count: firstPage.length,
    });
    track(event.name, event.properties);
  }, [firstPage, pantryItems]);

  const generateSection = canGenerate && (
    <View style={styles.section}>
      <Text variant="heading">Something new</Text>
      {generateDrinkIdea.data ? (
        <GeneratedRecipeCard idea={generateDrinkIdea.data} />
      ) : generateDrinkIdea.error ? (
        <EmptyState
          title="Couldn't generate an idea"
          description={generateErrorDescription(
            generateDrinkIdea.error,
            locale,
            () => router.push("/account"),
            mocktailsOnly,
          )}
          action={<Button onPress={() => generateDrinkIdea.mutate()}>Retry</Button>}
        />
      ) : (
        <Button
          variant="secondary"
          onPress={() => generateDrinkIdea.mutate()}
          disabled={generateDrinkIdea.isPending}
        >
          {generateDrinkIdea.isPending ? "Generating…" : "Generate a new idea"}
        </Button>
      )}
    </View>
  );

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: tabBarSpace }}>
      <View style={styles.header}>
        {pantry.isSuccess && pantry.data.length > 0 && <GearFilterChip surface="drink_ideas" />}
      </View>

      {pantry.isError || error ? (
        <EmptyState
          title="Something went wrong"
          description="We couldn't load your drink ideas. Check your connection and try again."
          action={
            <Button onPress={() => (pantry.isError ? pantry.refetch() : refetch())}>Retry</Button>
          }
        />
      ) : pantryIsEmpty ? (
        // Spec 0038 AC-5: no match query for an empty pantry, just the next step.
        <View style={styles.list}>
          <EmptyState
            title={t("drinkIdeas.emptyPantryTitle")}
            description={t("drinkIdeas.emptyPantryDescription")}
            action={
              <Button
                onPress={() => goToTab({ pathname: "/my-bar", params: { section: "pantry" } })}
              >
                {t("drinkIdeas.addIngredients")}
              </Button>
            }
          />
        </View>
      ) : pantry.isPending || isPending || gearEmpty.pending ? (
        <View style={styles.centered}>
          <Spinner label="Loading drink ideas" />
        </View>
      ) : gearEmpty.hidEverything ? (
        <View style={styles.list}>
          <GearEmptyState />
          {generateSection}
        </View>
      ) : matches.length === 0 ? (
        <View style={styles.list}>
          <EmptyState
            title="No drink ideas yet"
            description="Add a few ingredients to your pantry and we'll show you what you can make."
            action={
              <Button
                onPress={() => goToTab({ pathname: "/my-bar", params: { section: "pantry" } })}
              >
                Go to pantry
              </Button>
            }
          />
          {generateSection}
        </View>
      ) : (
        <View style={styles.list}>
          {canMakeNow.length > 0 && (
            <View style={styles.section}>
              <Text variant="heading">You can make now</Text>
              <View style={styles.grid}>
                {canMakeNow.map((match) => (
                  <View key={match.id} style={styles.gridItem}>
                    <RecipeCard
                      recipe={{
                        id: match.id,
                        name: match.name,
                        baseName: match.baseName,
                        imageUrl: match.imageUrl,
                        alcoholicStatus: match.alcoholicStatus,
                        missingTools: match.missingTools,
                        missingGlassFamily: match.missingGlassFamily,
                      }}
                      mocktailVersion={match.version === "mocktail"}
                      onOpen={() => openDrinkIdea(match.id, match.version)}
                    />
                  </View>
                ))}
              </View>
            </View>
          )}

          {almostThere.length > 0 && (
            <View style={styles.section}>
              <Text variant="heading">Almost there</Text>
              <View style={styles.grid}>
                {almostThere.map((match) => (
                  <View key={match.id} style={styles.gridItem}>
                    <RecipeCard
                      recipe={{
                        id: match.id,
                        name: match.name,
                        baseName: match.baseName,
                        imageUrl: match.imageUrl,
                        alcoholicStatus: match.alcoholicStatus,
                        missingTools: match.missingTools,
                        missingGlassFamily: match.missingGlassFamily,
                      }}
                      mocktailVersion={match.version === "mocktail"}
                      onOpen={() => openDrinkIdea(match.id, match.version)}
                      missingIngredientNames={match.missingIngredients.map(
                        (ingredient) => ingredient.name,
                      )}
                    />
                  </View>
                ))}
              </View>
            </View>
          )}

          {generateSection}

          {hasNextPage && (
            <View style={styles.centered}>
              {isFetchingNextPage ? (
                <Spinner label="Loading more drink ideas" />
              ) : (
                <Button variant="secondary" onPress={() => fetchNextPage()}>
                  Load more
                </Button>
              )}
            </View>
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  list: {
    paddingHorizontal: Spacing.four,
    gap: Spacing.four,
  },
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
  inlineLink: {
    textDecorationLine: "underline",
  },
});
