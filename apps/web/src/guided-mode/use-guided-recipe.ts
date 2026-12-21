"use client";

import { useLocale } from "next-intl";
import {
  guidedSourceFromRecipe,
  type GuidedSource,
  type Locale,
  type RecipeDetail,
} from "@bartendingapp/shared";
import { useMocktailsState } from "@/age-gate/age-gate-store";
import { useRecipeDetail } from "@/recipes/use-recipe-detail";

export type GuidedLoad =
  | { readonly status: "loading" }
  | { readonly status: "not_found" }
  | { readonly status: "unavailable" }
  | { readonly status: "error"; readonly retry: () => void }
  | { readonly status: "ready"; readonly recipe: RecipeDetail; readonly source: GuidedSource };

/**
 * Loads a catalog recipe for guided mode (spec 0103 AC-15) through the same
 * TanStack Query detail read the rest of the site uses. In mocktails only
 * mode (spec 0063) a recipe the recipe page would refuse is unavailable.
 */
export function useGuidedRecipe(recipeId: string | null): GuidedLoad {
  const locale = useLocale() as Locale;
  const query = useRecipeDetail(recipeId ?? "", { enabled: recipeId !== null });
  const mocktailsState = useMocktailsState();

  if (recipeId === null) return { status: "not_found" };
  if (query.isError) return { status: "error", retry: () => void query.refetch() };
  if (query.isPending) return { status: "loading" };
  const recipe = query.data;
  if (recipe === null) return { status: "not_found" };
  if (!recipe.mocktailSafe) {
    // The mode is not known until the gate store reads it; wait rather than flash the recipe.
    if (mocktailsState === "unknown") return { status: "loading" };
    if (mocktailsState === true) return { status: "unavailable" };
  }
  return { status: "ready", recipe, source: guidedSourceFromRecipe(recipe, locale) };
}
