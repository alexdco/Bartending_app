import { useMemo } from "react";
import {
  buildMocktailVersion,
  guidedSourceFromRecipe,
  guidedSourceFromSubmission,
  guidedSourceFromVersion,
  isMocktailEligible,
  type GuidedParams,
  type GuidedSource,
  type MocktailPicks,
  type MocktailVersion,
  type RecipeDetail,
} from "@bartendingapp/shared";

import { useSession } from "@/auth/use-session";
import { useActiveLocale } from "@/i18n";
import { useMocktailsOnly } from "@/mocktails/mocktails-context";
import { useRecipeVersion } from "@/recipe-versions/use-recipe-versions";
import { useRecipeDetail } from "@/recipes/use-recipe-detail";
import { useMyRecipeSubmission } from "@/submissions/use-submissions";

export interface GuidedReady {
  readonly status: "ready";
  /** The catalog recipe; null for a submission, or a version whose original failed to load. */
  readonly recipe: RecipeDetail | null;
  /** The drink's name: the recipe's, the version's own, or the submission's. */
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
 * Loads what guided mode shows for a catalog recipe (spec 0103 AC-14,
 * AC-15), matching web's use-guided-recipe.ts. The detail read is the
 * recipe screen's own query, so opening from there shows the first step
 * from the cache with no new fetch. With `version`, that version's lines
 * and instructions, with glass, method, and straining from the original
 * (none when that read fails); an unknown, foreign, or hidden version is
 * ignored and the original shows. With `mocktail`, the mocktail version
 * with the carried picks. In mocktails only mode (spec 0063) a recipe the
 * recipe screen would refuse is unavailable.
 */
export function useGuidedRecipe(recipeId: string, params: GuidedParams): GuidedLoad {
  const locale = useActiveLocale();
  const query = useRecipeDetail(recipeId);
  const versionQuery = useRecipeVersion(params.versionId);
  const mocktailsOnly = useMocktailsOnly();
  const recipe = query.data ?? null;
  const version = versionQuery.data ?? null;

  const mocktail = useMemo(
    () =>
      recipe !== null && version === null && params.mocktail && isMocktailEligible(recipe)
        ? buildMocktailVersion({ ingredients: recipe.ingredients, picks: params.picks })
        : null,
    [recipe, version, params.mocktail, params.picks],
  );
  // Memoized, so the steps and the resume fingerprint stay stable across renders.
  const source = useMemo(() => {
    if (version !== null) {
      return guidedSourceFromVersion(version, query.isError ? null : recipe, locale);
    }
    return recipe === null ? null : guidedSourceFromRecipe(recipe, locale, mocktail);
  }, [version, recipe, query.isError, locale, mocktail]);

  if (params.versionId !== null) {
    if (versionQuery.isError) return { status: "error", retry: () => void versionQuery.refetch() };
    if (versionQuery.isPending) return { status: "loading" };
    if (version !== null && source !== null) {
      // Wait for the original's read, but open without it when it fails (AC-14).
      if (query.isPending) return { status: "loading" };
      return {
        status: "ready",
        recipe: query.isError ? null : recipe,
        name: version.name,
        source,
        logRecipeId: version.originalVisible ? version.recipeId : null,
        mocktail: null,
        picks: NO_PICKS,
      };
    }
  }

  if (query.isError) return { status: "error", retry: () => void query.refetch() };
  if (query.isPending) return { status: "loading" };
  if (recipe === null || source === null) return { status: "not_found" };
  if (mocktailsOnly && !recipe.mocktailSafe) return { status: "unavailable" };
  return {
    status: "ready",
    recipe,
    name: recipe.name,
    source,
    logRecipeId: recipe.id,
    mocktail,
    picks: mocktail === null ? NO_PICKS : params.picks,
  };
}

/**
 * Loads one of your own submissions for guided mode (AC-2, AC-15) through
 * the read the edit form uses. Only the author can read it, from a signed in
 * account: a guest, another user's id, or a removed id shows not found. A
 * submission has no method (so no timer), no servings, no mocktail, and no
 * Log it.
 */
export function useGuidedSubmission(submissionId: string): GuidedLoad {
  const { isLinked, isLoading } = useSession();
  const query = useMyRecipeSubmission(submissionId);
  const submission = query.data ?? null;
  const source = useMemo(
    () => (submission === null ? null : guidedSourceFromSubmission(submission)),
    [submission],
  );

  if (isLoading) return { status: "loading" };
  if (!isLinked) return { status: "not_found" };
  if (query.isError) return { status: "error", retry: () => void query.refetch() };
  if (query.isPending) return { status: "loading" };
  if (submission === null || source === null) return { status: "not_found" };
  return {
    status: "ready",
    recipe: null,
    name: submission.name,
    source,
    logRecipeId: null,
    mocktail: null,
    picks: NO_PICKS,
  };
}
