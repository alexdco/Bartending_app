import { useMemo } from "react";
import {
  resolveGuidedRecipeLoad,
  resolveGuidedSubmissionLoad,
  type GuidedLoadState,
  type GuidedParams,
  type GuidedReadyState,
} from "@bartendingapp/shared";

import { useSession } from "@/auth/use-session";
import { useActiveLocale } from "@/i18n";
import { useMocktailsOnly } from "@/mocktails/mocktails-context";
import { useRecipeVersion } from "@/recipe-versions/use-recipe-versions";
import { useRecipeDetailRead } from "@/recipes/use-recipe-detail";
import { useMyRecipeSubmission } from "@/submissions/use-submissions";

export type GuidedReady = GuidedReadyState;

/** The shared load state, with Retry attached to the read that failed. */
export type GuidedLoad =
  | Exclude<GuidedLoadState, { readonly status: "error" }>
  | { readonly status: "error"; readonly retry: () => void }
  /** Spec 0114 AC-10: offline with no saved copy of the recipe. */
  | { readonly status: "unavailable_offline" };

function withRetry(state: GuidedLoadState, retry: () => void): GuidedLoad {
  return state.status === "error" ? { status: "error", retry } : state;
}

/**
 * Loads what guided mode shows for a catalog recipe (spec 0103 AC-14,
 * AC-15); which state that lands in is the shared `resolveGuidedRecipeLoad`,
 * the same rules as web. The detail read is the recipe screen's own query,
 * so opening from there shows the first step from the cache with no new
 * fetch. Memoized, so the steps and the resume fingerprint stay stable
 * across renders.
 */
export function useGuidedRecipe(recipeId: string, requested: GuidedParams): GuidedLoad {
  const locale = useActiveLocale();
  // Spec 0114 AC-3, AC-10, AC-11: the recipe screen's offline read, so a
  // saved copy opens guided mode offline.
  const query = useRecipeDetailRead(recipeId);
  const versionQuery = useRecipeVersion(requested.versionId);
  // AC-8: versions aren't saved for offline, so offline with no copy of the
  // version the base recipe opens. AC-3: a version already held keeps
  // rendering, so a running session never swaps recipes when the signal drops.
  const versionHeld = versionQuery.data !== undefined;
  const params = useMemo(
    () => (query.online || versionHeld ? requested : { ...requested, versionId: null }),
    [query.online, versionHeld, requested],
  );
  const mocktailsOnly = useMocktailsOnly();

  const state = useMemo(
    () =>
      resolveGuidedRecipeLoad({
        recipeId,
        params,
        locale,
        recipe: { status: query.status, data: query.data },
        version: { status: versionQuery.status, data: versionQuery.data },
        mocktailsOnly,
      }),
    [
      recipeId,
      params,
      locale,
      query.status,
      query.data,
      versionQuery.status,
      versionQuery.data,
      mocktailsOnly,
    ],
  );

  if (query.unavailableOffline) return { status: "unavailable_offline" };

  return withRetry(
    state,
    () =>
      void (state.status === "error" && state.failed === "version"
        ? versionQuery.refetch()
        : query.refetch()),
  );
}

/**
 * Loads one of your own submissions for guided mode (AC-2, AC-15) through
 * the read the edit form uses; the shared `resolveGuidedSubmissionLoad`
 * decides the state (a guest, another user's id, or a removed id is not
 * found).
 */
export function useGuidedSubmission(submissionId: string): GuidedLoad {
  const { isLinked, isLoading } = useSession();
  const query = useMyRecipeSubmission(submissionId);
  const state = useMemo(
    () =>
      resolveGuidedSubmissionLoad({
        sessionLoading: isLoading,
        isLinked,
        submission: { status: query.status, data: query.data },
      }),
    [isLoading, isLinked, query.status, query.data],
  );
  return withRetry(state, () => void query.refetch());
}
