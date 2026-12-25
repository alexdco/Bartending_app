"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  PARTY_PLAN_LIMITS,
  formatNumber,
  partyPlanErrorReason,
  type Locale,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";
import { useRecipeSearch } from "@/recipes/use-recipe-search";
import { partyDrinkElementId } from "./party-drink-card";
import { useAddPartyPlanDrink } from "./use-party-plans";

// Adds drinks from inside a plan (spec 0072 AC-3). The search is the app's
// recipe search, mocktail safe only in the mode (AC-12). A recipe already in
// the plan points to its card; a full plan disables adding.

const DEBOUNCE_MS = 300;
const RESULT_LIMIT = 8;

export interface PartyRecipeSearchProps {
  planId: string;
  recipeIds: readonly string[];
}

export function scrollToPartyDrink(recipeId: string) {
  const element = document.getElementById(partyDrinkElementId(recipeId));
  element?.scrollIntoView({ behavior: "smooth", block: "center" });
  element?.focus({ preventScroll: true });
}

export function PartyRecipeSearch({ planId, recipeIds }: PartyRecipeSearchProps) {
  const t = useTranslations("party");
  const tCommon = useTranslations("common");
  const locale = useLocale() as Locale;
  const [inputValue, setInputValue] = useState("");
  const [query, setQuery] = useState("");
  const { mocktailsOnly, ready } = useMocktailsQuery();
  const addDrink = useAddPartyPlanDrink("plan_search", planId);

  useEffect(() => {
    const timeout = setTimeout(() => setQuery(inputValue.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [inputValue]);

  const search = useRecipeSearch({
    query,
    statusFilter: null,
    sort: "popular",
    mocktailsOnly,
    enabled: query !== "" && ready,
  });
  const results = (search.data?.pages[0] ?? []).slice(0, RESULT_LIMIT);
  const full = recipeIds.length >= PARTY_PLAN_LIMITS.maxDrinks;
  const reason = addDrink.isError ? partyPlanErrorReason(addDrink.error) : null;
  const fullMessage = t("planFull", { max: formatNumber(PARTY_PLAN_LIMITS.maxDrinks, locale, 0) });

  return (
    <section className="flex flex-col gap-two print:hidden">
      <Input
        label={t("addDrinkLabel")}
        placeholder={t("addDrinkPlaceholder")}
        value={inputValue}
        onChange={(event) => setInputValue(event.target.value)}
        disabled={full}
      />
      {full && (
        <Text variant="bodySmall" muted role="status">
          {fullMessage}
        </Text>
      )}
      {reason !== null && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {reason === "drink_limit" ? fullMessage : t("addDrinkFailed")}
        </Text>
      )}
      {query !== "" && !full && (
        <div className="flex flex-col gap-one rounded-medium border border-border bg-surface p-two">
          {search.isPending ? (
            <div className="flex justify-center py-two">
              <Spinner label={t("searchingRecipes")} />
            </div>
          ) : results.length === 0 ? (
            <Text variant="bodySmall" muted>
              {t("noMatchingRecipes")}
            </Text>
          ) : (
            results.map((recipe) => {
              const inPlan = recipeIds.includes(recipe.id);
              return (
                <div
                  key={recipe.id}
                  className="flex items-center justify-between gap-two px-two py-one"
                >
                  <Text variant="body">{recipe.name}</Text>
                  {inPlan ? (
                    <Button variant="secondary" onClick={() => scrollToPartyDrink(recipe.id)}>
                      {t("inPlan")}
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      disabled={addDrink.isPending}
                      onClick={() =>
                        addDrink.mutate(
                          { planId, recipeId: recipe.id },
                          { onSuccess: () => setInputValue("") },
                        )
                      }
                    >
                      {tCommon("add")}
                    </Button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
}
