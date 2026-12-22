"use client";

import { useMemo } from "react";
import { useLocale } from "next-intl";
import {
  resolveGuidedRecipeLoad,
  type GuidedLoadState,
  type GuidedParams,
  type GuidedReadyState,
  type Locale,
} from "@bartendingapp/shared";
import { useMocktailsState } from "@/age-gate/age-gate-store";
import { useRecipeVersion } from "@/recipe-versions/use-recipe-versions";
import { useRecipeDetail } from "@/recipes/use-recipe-detail";

export type GuidedReady = GuidedReadyState;

/** The shared load state, with Retry attached to the read that failed. */
export type GuidedLoad =
  | Exclude<GuidedLoadState, { readonly status: "error" }>
  | { readonly status: "error"; readonly retry: () => void };

export function withRetry(state: GuidedLoadState, retry: () => void): GuidedLoad {
  return state.status === "error" ? { status: "error", retry } : state;
}

/**
 * Loads what guided mode shows (spec 0103 AC-14, AC-15) through the same
 * TanStack Query reads the recipe page uses; which state that lands in (the
 * version, the original, not found, unavailable) is the shared
 * `resolveGuidedRecipeLoad`. Memoized, so the steps and the resume
 * fingerprint stay stable across renders.
 */
export function useGuidedRecipe(recipeId: string | null, params: GuidedParams): GuidedLoad {
  const locale = useLocale() as Locale;
  const query = useRecipeDetail(recipeId ?? "", { enabled: recipeId !== null });
  const versionQuery = useRecipeVersion(recipeId === null ? null : params.versionId);
  const mocktailsState = useMocktailsState();
  const state = useMemo(
    () =>
      resolveGuidedRecipeLoad({
        recipeId,
        params,
        locale,
        recipe: { status: query.status, data: query.data },
        version: { status: versionQuery.status, data: versionQuery.data },
        mocktailsOnly: mocktailsState,
      }),
    [
      recipeId,
      params,
      locale,
      query.status,
      query.data,
      versionQuery.status,
      versionQuery.data,
      mocktailsState,
    ],
  );

  return withRetry(
    state,
    () =>
      void (state.status === "error" && state.failed === "version"
        ? versionQuery.refetch()
        : query.refetch()),
  );
}
