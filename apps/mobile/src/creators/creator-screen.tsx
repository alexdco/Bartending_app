import { useEffect, useMemo, useRef } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import {
  appendCreatorRecipes,
  buildCreatorPageViewedEvent,
  isCreatorPublicId,
  RATING_AVERAGE_FORMAT,
  type CreatorPage,
  type CreatorRecipe,
} from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { StarRating } from "@/ratings/star-rating";
import { RecipeCard } from "@/recipes/recipe-card";
import { CreatorShareButton } from "./creator-share-button";
import { useCreatorPage, useCreatorRecipes } from "./use-creator-page";

// Spec 0110 AC-1 to AC-3, AC-6, AC-10, AC-15, AC-17, AC-18 on mobile. The
// unfiltered row decides page versus not found and carries the name, date,
// and owner banner; the stats and the list follow mocktails mode, and show
// their loading state until it is known, never the unfiltered numbers.

export function CreatorScreen({ publicId }: { publicId: string }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const valid = isCreatorPublicId(publicId);
  const page = useCreatorPage(publicId, { filtered: false });
  useTrackPageViewed(page.data);

  const content = (() => {
    if (!valid || page.data === null) {
      // AC-3: the same state for an unknown id, a hidden page, or a block.
      return (
        <EmptyState title={t("creators.notFoundTitle")} description={t("creators.notFoundBody")} />
      );
    }
    if (page.isError) {
      return (
        <EmptyState
          title={t("creators.loadError")}
          action={<Button onPress={() => page.refetch()}>{t("creators.retry")}</Button>}
        />
      );
    }
    if (!page.data) {
      return (
        <View style={styles.centered}>
          <Spinner label={t("creators.loading")} />
        </View>
      );
    }
    return <CreatorBody page={page.data} />;
  })();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackButton />
        {content}
      </ScrollView>
    </SafeAreaView>
  );
}

/** AC-17: once per successful page load, not on a refetch. */
function useTrackPageViewed(page: CreatorPage | null | undefined) {
  const tracked = useRef<string | null>(null);
  useEffect(() => {
    if (!page || tracked.current === page.publicId) return;
    tracked.current = page.publicId;
    const event = buildCreatorPageViewedEvent({
      public_id: page.publicId,
      is_owner: page.isOwner,
      recipe_count: page.recipeCount,
    });
    track(event.name, event.properties);
  }, [page]);
}

function CreatorBody({ page }: { page: CreatorPage }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const locale = useActiveLocale();
  const since = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(
    new Date(page.contributorSince),
  );
  const isPreview = page.isOwner && page.ownerStatus !== null && page.ownerStatus !== "live";

  return (
    <View style={styles.body}>
      {isPreview && page.ownerStatus && (
        // AC-6: the owner sees why their page isn't public.
        <View
          accessibilityRole="summary"
          style={[styles.banner, { borderColor: theme.border, backgroundColor: theme.surface }]}
        >
          <Text variant="body">{t(`creators.status.${page.ownerStatus}`)}</Text>
        </View>
      )}
      <View style={styles.identity}>
        <Text variant="display">{page.displayName ?? t("creators.nameNotApproved")}</Text>
        <Text variant="body" muted>
          {t("creators.contributorSince", { date: since })}
        </Text>
      </View>
      <FilteredStats publicId={page.publicId} />
      {/* AC-15: only a page others can open is worth sharing. */}
      {!isPreview && page.displayName && (
        <View style={styles.shareRow}>
          <CreatorShareButton publicId={page.publicId} title={page.displayName} />
        </View>
      )}
      <Text variant="heading">{t("creators.recipesHeading")}</Text>
      <CreatorRecipes publicId={page.publicId} displayName={page.displayName} />
    </View>
  );
}

function FilteredStats({ publicId }: { publicId: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const stats = useCreatorPage(publicId, { filtered: true });

  if (stats.isError) {
    return (
      <View style={styles.inlineError}>
        <Text variant="bodySmall" accessibilityRole="alert" style={{ color: theme.danger }}>
          {t("creators.loadError")}
        </Text>
        <Button variant="secondary" onPress={() => stats.refetch()}>
          {t("creators.retry")}
        </Button>
      </View>
    );
  }
  if (!stats.data) {
    return <Spinner label={t("creators.loading")} />;
  }

  const page = stats.data;
  const average =
    page.ratingAverage === null
      ? null
      : new Intl.NumberFormat(locale, RATING_AVERAGE_FORMAT).format(page.ratingAverage);

  return (
    <View style={styles.stats}>
      <Text variant="body">{t("creators.recipeCount", { count: page.recipeCount })}</Text>
      {average === null ? (
        <Text variant="body" muted>
          {t("creators.notEnoughRatings")}
        </Text>
      ) : (
        <View
          style={styles.ratingRow}
          accessible
          accessibilityLabel={t("ratings.starsLabel", { average, count: page.ratingCount })}
        >
          <StarRating value={page.ratingAverage ?? 0} size="small" />
          <Text variant="body">{t("ratings.summary", { average, count: page.ratingCount })}</Text>
        </View>
      )}
      <Text variant="body">{t("creators.commentCount", { count: page.commentCount })}</Text>
    </View>
  );
}

function CreatorRecipes({
  publicId,
  displayName,
}: {
  publicId: string;
  displayName: string | null;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const recipes = useCreatorRecipes(publicId, true);

  // Offset paging can repeat a row when a recipe is approved mid browse.
  const rows = useMemo(
    () =>
      (recipes.data?.pages ?? []).reduce<readonly CreatorRecipe[]>(
        (loaded, next) => appendCreatorRecipes(loaded, next),
        [],
      ),
    [recipes.data],
  );

  if (recipes.isError && !recipes.isFetchNextPageError) {
    return (
      <EmptyState
        title={t("creators.loadError")}
        action={<Button onPress={() => recipes.refetch()}>{t("creators.retry")}</Button>}
      />
    );
  }
  if (recipes.isPending) {
    return (
      <View style={styles.centered}>
        <Spinner label={t("creators.loadingRecipes")} />
      </View>
    );
  }
  if (rows.length === 0 && recipes.mocktailsOnly && displayName) {
    // AC-10: a live creator with no mocktail safe recipe, not a not found.
    return <EmptyState title={t("creators.noMocktails", { name: displayName })} />;
  }

  return (
    <View style={styles.listBlock}>
      <View style={styles.grid}>
        {rows.map((recipe) => (
          <View key={recipe.id} style={styles.gridItem}>
            <RecipeCard recipe={recipe} />
            <CreatorRecipeRating recipe={recipe} />
          </View>
        ))}
      </View>
      {recipes.isFetchNextPageError && (
        <Text variant="bodySmall" accessibilityRole="alert" style={{ color: theme.danger }}>
          {t("creators.loadMoreError")}
        </Text>
      )}
      {recipes.hasNextPage && (
        <View style={styles.centered}>
          {recipes.isFetchingNextPage ? (
            <Spinner label={t("creators.loadingRecipes")} />
          ) : (
            <Button variant="secondary" onPress={() => recipes.fetchNextPage()}>
              {recipes.isFetchNextPageError ? t("creators.retry") : t("creators.loadMore")}
            </Button>
          )}
        </View>
      )}
    </View>
  );
}

/** AC-2: the recipe's own average and count, the way the recipe page shows them. */
function CreatorRecipeRating({ recipe }: { recipe: CreatorRecipe }) {
  const { t } = useTranslation();
  const locale = useActiveLocale();

  if (recipe.ratingAverage === null || recipe.ratingCount === 0) {
    return (
      <Text variant="bodySmall" muted>
        {t("creators.noRatings")}
      </Text>
    );
  }
  const average = new Intl.NumberFormat(locale, RATING_AVERAGE_FORMAT).format(recipe.ratingAverage);
  return (
    <View
      style={styles.ratingRow}
      accessible
      accessibilityLabel={t("ratings.starsLabel", { average, count: recipe.ratingCount })}
    >
      <StarRating value={recipe.ratingAverage} size="small" />
      <Text variant="bodySmall" muted>
        {t("ratings.summary", { average, count: recipe.ratingCount })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.four },
  body: { gap: Spacing.four },
  banner: { borderWidth: 1, borderRadius: 12, padding: Spacing.three },
  identity: { gap: Spacing.two },
  stats: { gap: Spacing.one },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: Spacing.two },
  inlineError: { gap: Spacing.two, alignItems: "flex-start" },
  shareRow: { alignItems: "flex-start" },
  listBlock: { gap: Spacing.three },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.three },
  gridItem: { width: "47%", gap: Spacing.one },
  centered: { alignItems: "center", justifyContent: "center", paddingVertical: Spacing.four },
});
