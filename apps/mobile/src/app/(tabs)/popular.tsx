import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Chip } from "@/components/chip";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { RecipeCard } from "@/recipes/recipe-card";
import { usePopularRegions, usePopularByRegion } from "@/popular/use-popular-by-region";
import { useQuizBySource } from "@/quizzes/use-quizzes";
import { useMocktailsOnly } from "@/mocktails/mocktails-context";
import { goToTab } from "@/navigation/go-to-tab";

export default function PopularScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ region?: string }>();

  const regionsQuery = usePopularRegions();
  const regions = regionsQuery.data ?? [];

  // The route param is the one source of the region: this tab stays mounted,
  // so a later goToTab with a new region must win over an earlier pick, and a
  // chip writes the param instead of local state (spec 0102 AC-12).
  const requestedRegion = params.region ?? null;
  const selectedRegion =
    requestedRegion && regions.includes(requestedRegion) ? requestedRegion : (regions[0] ?? null);

  const recipesQuery = usePopularByRegion(selectedRegion);
  const recipes = recipesQuery.data ?? [];
  // Quizzes are hidden in mocktails only mode (spec 0063 AC-10).
  const mocktailsOnly = useMocktailsOnly();
  const quizQuery = useQuizBySource("recipe_region", mocktailsOnly ? null : selectedRegion);
  const quiz = mocktailsOnly ? null : (quizQuery.data ?? null);
  const { t } = useTranslation();
  const browseAll = () => goToTab("/search");

  return (
    // The header badge bar and the tab bar already clear the system bars.
    <SafeAreaView
      edges={["left", "right"]}
      style={[styles.container, { backgroundColor: theme.bg }]}
    >
      <ScrollView contentContainerStyle={styles.list}>
        <View style={styles.header}>
          <Text variant="display">Popular drinks by region</Text>
        </View>

        {regionsQuery.error ? (
          <EmptyState
            title="Something went wrong"
            description="We couldn't load the region list. Check your connection and try again."
            action={<Button onPress={() => regionsQuery.refetch()}>Retry</Button>}
          />
        ) : regionsQuery.isPending ? (
          <View style={styles.centered}>
            <Spinner label="Loading regions" />
          </View>
        ) : regions.length === 0 ? (
          <EmptyState
            title={t("popular.emptyTitle")}
            description={t("popular.emptyDescription")}
            action={<Button onPress={browseAll}>{t("popular.browseAll")}</Button>}
          />
        ) : (
          <>
            <View style={styles.chipRow}>
              {regions.map((region) => (
                <Chip
                  key={region}
                  accessibilityRole="button"
                  selected={region === selectedRegion}
                  onSelectedChange={() => router.setParams({ region })}
                >
                  {region}
                </Chip>
              ))}
            </View>

            {quiz && (
              <TouchableOpacity
                onPress={() => router.push(`/quizzes/${quiz.id}`)}
                accessibilityRole="button"
              >
                <Card>
                  <Text variant="label">Take the quiz: {quiz.title}</Text>
                </Card>
              </TouchableOpacity>
            )}

            {recipesQuery.error ? (
              <EmptyState
                title="Something went wrong"
                description="We couldn't load this region's popular drinks. Check your connection and try again."
                action={<Button onPress={() => recipesQuery.refetch()}>Retry</Button>}
              />
            ) : recipesQuery.isPending ? (
              <View style={styles.centered}>
                <Spinner label="Loading popular drinks" />
              </View>
            ) : recipes.length === 0 ? (
              <EmptyState
                title={t("popular.regionEmptyTitle")}
                description={t("popular.regionEmptyDescription")}
                action={<Button onPress={browseAll}>{t("popular.browseAll")}</Button>}
              />
            ) : (
              <View style={styles.grid}>
                {recipes.map((recipe) => (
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
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    gap: Spacing.three,
    padding: Spacing.four,
  },
  list: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.four,
    gap: Spacing.four,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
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
