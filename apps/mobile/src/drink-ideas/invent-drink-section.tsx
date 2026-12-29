import { ScrollView, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { useTabBarSpace } from "@/components/tab-bar-space";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { goToTab } from "@/navigation/go-to-tab";
import { usePantry } from "@/pantry/use-pantry";
import { DrinkIdeaGenerator, MIN_PANTRY_INGREDIENTS_FOR_GENERATION } from "./drink-idea-generator";

/**
 * Spec 0108 AC-1: the AI drink idea on its own, so nobody has to scroll past
 * every match in Drink ideas to find it. A short pantry gets the next step.
 */
export function InventDrinkSection() {
  const { t } = useTranslation();
  const tabBarSpace = useTabBarSpace();
  const pantry = usePantry();

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: tabBarSpace }]}>
      {pantry.isError ? (
        <EmptyState
          title={t("common.somethingWentWrong")}
          description={t("pantry.loadError")}
          action={<Button onPress={() => pantry.refetch()}>{t("common.retry")}</Button>}
        />
      ) : pantry.isPending ? (
        <View style={styles.centered}>
          <Spinner label={t("pantry.loading")} />
        </View>
      ) : pantry.data.length < MIN_PANTRY_INGREDIENTS_FOR_GENERATION ? (
        <EmptyState
          title={t("drinkIdeas.emptyPantryTitle")}
          description={t("myBar.inventNeedsMore")}
          action={
            <Button onPress={() => goToTab({ pathname: "/my-bar", params: { section: "pantry" } })}>
              {t("drinkIdeas.addIngredients")}
            </Button>
          }
        />
      ) : (
        <>
          <Text variant="body" muted>
            {t("myBar.inventIntro")}
          </Text>
          <DrinkIdeaGenerator variant="primary" />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: Spacing.four,
    padding: Spacing.four,
  },
  centered: {
    alignItems: "center",
    paddingVertical: Spacing.six,
  },
});
