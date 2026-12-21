"use client";

import { useLocale } from "next-intl";
import {
  buildMocktailVersion,
  guidedSourceFromRecipe,
  guidedSourceFromVersion,
  isMocktailEligible,
  type GuidedParams,
  type GuidedSource,
  type Locale,
  type MocktailPicks,
  type MocktailVersion,
  type RecipeDetail,
} from "@bartendingapp/shared";
import { useMocktailsState } from "@/age-gate/age-gate-store";
import { useRecipeVersion } from "@/recipe-versions/use-recipe-versions";
import { useRecipeDetail } from "@/recipes/use-recipe-detail";

export interface GuidedReady {
  readonly status: "ready";
  /** The catalog recipe; null for a version whose original is gone or failed to load. */
  readonly recipe: RecipeDetail | null;
  /** The drink's name: the recipe's, or the version's own. */
  readonly name: string;
  readonly source: GuidedSource;
  /** The catalog recipe Log it logs (a version logs its original); null hides Log it (AC-13). */
  readonly logRecipeId: string | null;
  /** The mocktail version on screen, or null (AC-14). */
  readonly mocktail: MocktailVersion | null;
  /** The picks behind `mocktail`; empty when it is off. */
  readonly picks: MocktailPicks;
}

export type GuidedLoad =
  | { readonly status: "loading" }
  | { readonly status: "not_found" }
  | { readonly status: "unavailable" }
  | { readonly status: "error"; readonly retry: () => void }
  | GuidedReady;

const NO_PICKS: MocktailPicks = {};

/**
 * Loads what guided mode shows (spec 0103 AC-14, AC-15) through the same
 * TanStack Query reads the recipe page uses. With `version`, that version's
 * lines and instructions, with glass, method, and straining from the
 * original's detail (none when that read fails); an unknown, foreign, or
 * hidden version is ignored and the original shows. With `mocktail` on a
 * recipe whose switch would show, the mocktail version with the carried
 * picks. In mocktails only mode (spec 0063) a recipe the recipe page would
 * refuse is unavailable.
 */
export function useGuidedRecipe(recipeId: string | null, params: GuidedParams): GuidedLoad {
  const locale = useLocale() as Locale;
  const query = useRecipeDetail(recipeId ?? "", { enabled: recipeId !== null });
  const versionQuery = useRecipeVersion(recipeId === null ? null : params.versionId);
  const mocktailsState = useMocktailsState();

  if (recipeId === null) return { status: "not_found" };

  if (params.versionId !== null) {
    if (versionQuery.isError) return { status: "error", retry: () => void versionQuery.refetch() };
    if (versionQuery.isPending) return { status: "loading" };
    const version = versionQuery.data;
    if (version !== null) {
      // Wait for the original's read, but open without it when it fails (AC-14).
      if (query.isPending) return { status: "loading" };
      const original = query.isError ? null : query.data;
      return {
        status: "ready",
        recipe: original,
        name: version.name,
        source: guidedSourceFromVersion(version, original, locale),
        logRecipeId: version.originalVisible ? version.recipeId : null,
        mocktail: null,
        picks: NO_PICKS,
      };
    }
  }

  if (query.isError) return { status: "error", retry: () => void query.refetch() };
  if (query.isPending) return { status: "loading" };
  const recipe = query.data;
  if (recipe === null) return { status: "not_found" };
  if (!recipe.mocktailSafe) {
    // The mode is not known until the gate store reads it; wait rather than flash the recipe.
    if (mocktailsState === "unknown") return { status: "loading" };
    if (mocktailsState === true) return { status: "unavailable" };
  }
  // A version (even an ignored one) hides the mocktail switch, so `mocktail`
  // is already off with one (parseGuidedParams); a recipe with no swaps ignores it.
  const mocktail =
    params.mocktail && isMocktailEligible(recipe)
      ? buildMocktailVersion({ ingredients: recipe.ingredients, picks: params.picks })
      : null;
  return {
    status: "ready",
    recipe,
    name: recipe.name,
    source: guidedSourceFromRecipe(recipe, locale, mocktail),
    logRecipeId: recipe.id,
    mocktail,
    picks: mocktail === null ? NO_PICKS : params.picks,
  };
}
