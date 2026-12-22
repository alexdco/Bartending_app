import { useMemo } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";

import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { RecipeCard } from "@/recipes/recipe-card";
import { useSeasonalCollectionRecipes } from "@/seasonal/use-seasonal-collection";
import { goToTab } from "@/navigation/go-to-tab";

// Spec 0080 AC-12, AC-14: the full seasonal collection, opened from the
// homepage row's title (or a deep link), by fame_score, loading more as the
// visitor scrolls. Mobile has no index screen.
//
// The header comes from collection_name on the first page. No rows outside
// mocktails mode means the slug is unknown, disabled, or thin: the not found
// state. No rows in the mode means a real collection may simply have no safe
// drinks, so the empty state shows instead (the server cannot tell them
// apart in the mode, and the web page makes the same call).
export default function SeasonalCollectionScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { slug: rawSlug } = useLocalSearchParams<{ slug?: string }>();
  const slug = typeof rawSlug === "string" ? rawSlug : "";

  const {
    data,
    error,
    isPending,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch,
    mocktailsOnly,
  } = useSeasonalCollectionRecipes(slug);

  const recipes = useMemo(() => data?.pages.flatMap((page) => page.recipes) ?? [], [data]);
  const collection = data?.pages[0]?.collection ?? null;
  const goHome = () => goToTab("/");

  const header = (
    <View style={styles.header}>
      <BackButton />
      <Text variant="display">{collection?.name ?? t("seasonal.title")}</Text>
      {collection ? <Text muted>{collection.description}</Text> : null}
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      {error ? (
        <>
          {header}
          <EmptyState
            title={t("seasonal.errorTitle")}
            description={t("seasonal.errorDescription")}
            action={<Button onPress={() => refetch()}>{t("seasonal.retry")}</Button>}
          />
        </>
      ) : isPending ? (
        <>
          {header}
          <View style={styles.centered}>
            <Spinner label={t("seasonal.loading")} />
          </View>
        </>
      ) : (
        <FlatList
          data={recipes}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.row}
          contentContainerStyle={styles.list}
          ListHeaderComponent={header}
          renderItem={({ item }) => (
            <View style={styles.gridItem}>
              <RecipeCard recipe={item} />
            </View>
          )}
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) {
              void fetchNextPage();
            }
          }}
          ListEmptyComponent={
            mocktailsOnly ? (
              <EmptyState
                title={t("seasonal.emptyTitle")}
                description={t("seasonal.emptyDescription")}
                action={<Button onPress={goHome}>{t("seasonal.goHome")}</Button>}
              />
            ) : (
              <EmptyState
                title={t("seasonal.notFoundTitle")}
                description={t("seasonal.notFoundDescription")}
                action={<Button onPress={goHome}>{t("seasonal.goHome")}</Button>}
              />
            )
          }
          ListFooterComponent={
            isFetchingNextPage ? (
              <View style={styles.centered}>
                <Spinner label={t("seasonal.loadingMore")} />
              </View>
            ) : null
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    gap: Spacing.three,
    paddingVertical: Spacing.four,
  },
  list: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.four,
    gap: Spacing.three,
  },
  row: {
    gap: Spacing.three,
  },
  gridItem: {
    flex: 1,
    maxWidth: "50%",
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.four,
  },
});
