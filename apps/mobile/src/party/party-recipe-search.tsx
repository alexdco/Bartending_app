import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { PARTY_PLAN_LIMITS, formatNumber, partyPlanErrorReason } from "@bartendingapp/shared";

import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { useRecipeSearch } from "@/recipes/use-recipe-search";
import { useAddPartyPlanDrink } from "./use-party-plans";

// Adds drinks from inside a plan (spec 0072 AC-3). The search is the app's
// recipe search, mocktail safe only in the mode (AC-12, the hook reads the
// mode itself). A recipe already in the plan points to its card; a full plan
// disables adding.

const DEBOUNCE_MS = 300;
const RESULT_LIMIT = 8;

export interface PartyRecipeSearchProps {
  planId: string;
  recipeIds: readonly string[];
  /** Scrolls the plan screen to a drink's card. */
  onShowDrink: (recipeId: string) => void;
}

export function PartyRecipeSearch({ planId, recipeIds, onShowDrink }: PartyRecipeSearchProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const [inputValue, setInputValue] = useState("");
  const [query, setQuery] = useState("");
  const addDrink = useAddPartyPlanDrink("plan_search", planId);

  useEffect(() => {
    const timeout = setTimeout(() => setQuery(inputValue.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [inputValue]);

  const search = useRecipeSearch({
    query,
    statusFilter: null,
    sort: "popular",
    enabled: query !== "",
  });
  const results = (search.data?.pages[0] ?? []).slice(0, RESULT_LIMIT);
  const full = recipeIds.length >= PARTY_PLAN_LIMITS.maxDrinks;
  const reason = addDrink.isError ? partyPlanErrorReason(addDrink.error) : null;
  const fullMessage = t("party.planFull", {
    max: formatNumber(PARTY_PLAN_LIMITS.maxDrinks, locale, 0),
  });

  return (
    <View style={styles.section}>
      <Input
        label={t("party.addDrinkLabel")}
        placeholder={t("party.addDrinkPlaceholder")}
        value={inputValue}
        onChangeText={setInputValue}
        editable={!full}
      />
      {full && (
        <Text variant="bodySmall" muted accessibilityLiveRegion="polite">
          {fullMessage}
        </Text>
      )}
      {reason !== null && (
        <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
          {reason === "drink_limit" ? fullMessage : t("party.addDrinkFailed")}
        </Text>
      )}
      {query !== "" && !full && (
        <View
          style={[styles.results, { borderColor: theme.border, backgroundColor: theme.surface }]}
        >
          {search.isPending ? (
            <View style={styles.centered}>
              <Spinner label={t("party.searchingRecipes")} />
            </View>
          ) : results.length === 0 ? (
            <Text variant="bodySmall" muted>
              {t("party.noMatchingRecipes")}
            </Text>
          ) : (
            results.map((recipe) => {
              const inPlan = recipeIds.includes(recipe.id);
              return (
                <View key={recipe.id} style={styles.row}>
                  <Text variant="body" style={styles.name}>
                    {recipe.name}
                  </Text>
                  {inPlan ? (
                    <Button variant="secondary" onPress={() => onShowDrink(recipe.id)}>
                      {t("party.inPlan")}
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      disabled={addDrink.isPending}
                      onPress={() =>
                        addDrink.mutate(
                          { planId, recipeId: recipe.id },
                          { onSuccess: () => setInputValue("") },
                        )
                      }
                    >
                      {t("party.add")}
                    </Button>
                  )}
                </View>
              );
            })
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.two,
  },
  results: {
    gap: Spacing.one,
    borderWidth: 1,
    borderRadius: Radii.medium,
    padding: Spacing.two,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
  },
  name: {
    flexShrink: 1,
  },
  centered: {
    alignItems: "center",
    paddingVertical: Spacing.two,
  },
});
