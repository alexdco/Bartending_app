import { useEffect, useMemo, useRef } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { useTabBarSpace } from "@/components/tab-bar-space";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { RecipeCard } from "@/recipes/recipe-card";
import { usePantry } from "@/pantry/use-pantry";
import { buildDrinkIdeaGeneratedEvent } from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { useDrinkIdeas, useDrinkIdeasGearEmpty } from "@/drink-ideas/use-drink-ideas";
import { GearEmptyState } from "@/pantry/gear-empty-state";
import { GearFilterChip } from "@/pantry/gear-filter-chip";
import {
  DrinkIdeaGenerator,
  MIN_PANTRY_INGREDIENTS_FOR_GENERATION,
} from "@/drink-ideas/drink-idea-generator";
import { openDrinkIdea } from "@/drink-ideas/drink-idea-opened";
import { goToTab } from "@/navigation/go-to-tab";

/** The Drink ideas section of My bar (specs 0106 AC-4, 0108 AC-1). */
export function DrinkIdeasSection() {
  const tabBarSpace = useTabBarSpace();

  const { t } = useTranslation();
  const pantry = usePantry();
  const pantryItems = pantry.data;
  const pantryIsEmpty = pantry.isSuccess && pantry.data.length === 0;
  const { data, error, isPending, isFetchingNextPage, hasNextPage, fetchNextPage, refetch } =
    useDrinkIdeas({ enabled: pantry.isSuccess && pantry.data.length > 0 });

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
      <DrinkIdeaGenerator />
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
});
