"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import {
  acknowledgeRecipeVersionOriginal,
  buildRecipeVersionDeletedEvent,
  deleteRecipeVersion,
  fetchMyRecipeVersions,
  fetchRecipeVersion,
  fetchRecipeVersions,
  myRecipeVersionsQueryKey,
  myRecipeVersionsQueryKeyPrefix,
  recipeVersionQueryKey,
  recipeVersionQueryKeyPrefix,
  recipeVersionsQueryKey,
  recipeVersionSavedEventFor,
  recipeVersionsQueryKeyPrefix,
  saveRecipeVersion,
  type Locale,
  type RecipeVersionResult,
  type SaveRecipeVersionInput,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { useSession } from "@/auth/use-session";
import { supabase } from "@/lib/supabase";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";

// Spec 0083: the caller's recipe versions. Every read waits for the session
// (guests included) and the mocktails only flag, and refetches when the
// window regains focus (AC-18). Any save, delete, or Dismiss refreshes the
// switcher, the single version, and My versions.

/** Logs an unexpected failure; expected ones are shown inline. */
function reportUnknown<T>(result: RecipeVersionResult<T>): RecipeVersionResult<T> {
  if (!result.ok && result.error === "unknown") {
    console.error("Recipe version write failed", result.cause);
  }
  return result;
}

export function refreshRecipeVersions(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: recipeVersionsQueryKeyPrefix });
  void queryClient.invalidateQueries({ queryKey: recipeVersionQueryKeyPrefix });
  void queryClient.invalidateQueries({ queryKey: myRecipeVersionsQueryKeyPrefix });
}

/** AC-6: the switcher's versions of one recipe, oldest first. */
export function useRecipeVersions(recipeId: string) {
  const { session } = useSession();
  const locale = useLocale() as Locale;
  const { mocktailsOnly, ready } = useMocktailsQuery();
  return useQuery({
    queryKey: recipeVersionsQueryKey(recipeId, locale, mocktailsOnly),
    queryFn: () => fetchRecipeVersions(supabase, recipeId, { locale, mocktailsOnly }),
    enabled: session !== null && ready,
    refetchOnWindowFocus: true,
  });
}

/** AC-5, AC-9: one version; null when missing, not the caller's, or hidden by the mode. */
export function useRecipeVersion(id: string | null) {
  const { session } = useSession();
  const locale = useLocale() as Locale;
  const { mocktailsOnly, ready } = useMocktailsQuery();
  return useQuery({
    queryKey: recipeVersionQueryKey(id ?? "", locale, mocktailsOnly),
    queryFn: () => fetchRecipeVersion(supabase, id ?? "", { locale, mocktailsOnly }),
    enabled: id !== null && session !== null && ready,
    refetchOnWindowFocus: true,
  });
}

/** AC-10: every visible version, newest update first. */
export function useMyRecipeVersions() {
  const { session } = useSession();
  const locale = useLocale() as Locale;
  const { mocktailsOnly, ready } = useMocktailsQuery();
  return useQuery({
    queryKey: myRecipeVersionsQueryKey(locale, mocktailsOnly),
    queryFn: () => fetchMyRecipeVersions(supabase, { locale, mocktailsOnly }),
    enabled: session !== null && ready,
    refetchOnWindowFocus: true,
  });
}

/** AC-3 to AC-5, AC-18: create or update. */
export function useSaveRecipeVersion() {
  const queryClient = useQueryClient();
  return useMutation({
    // AC-5: offline, a save must fail with "Couldn't save your version",
    // not pause on "Saving" until the network returns (the default mode).
    networkMode: "always",
    mutationFn: async (input: SaveRecipeVersionInput) =>
      reportUnknown(await saveRecipeVersion(supabase, input)),
    onSuccess: (result, input) => {
      if (result.ok) {
        refreshRecipeVersions(queryClient);
        const event = recipeVersionSavedEventFor(input);
        track(event.name, event.properties);
      }
    },
  });
}

/** What a delete needs: the version, and its original's id for analytics (AC-22). */
export interface DeleteRecipeVersionInput {
  readonly id: string;
  readonly recipeId: string | null;
}

/** AC-14. */
export function useDeleteRecipeVersion() {
  const queryClient = useQueryClient();
  return useMutation({
    // AC-14: offline, a delete fails with its message instead of pausing.
    networkMode: "always",
    mutationFn: async ({ id }: DeleteRecipeVersionInput) =>
      reportUnknown(await deleteRecipeVersion(supabase, id)),
    onSuccess: (result, { recipeId }) => {
      if (result.ok) {
        refreshRecipeVersions(queryClient);
        const event = buildRecipeVersionDeletedEvent({ recipe_id: recipeId });
        track(event.name, event.properties);
      }
    },
  });
}

/** AC-8 Dismiss. */
export function useAcknowledgeRecipeVersionOriginal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      reportUnknown(await acknowledgeRecipeVersionOriginal(supabase, id)),
    onSuccess: (result) => {
      if (result.ok) {
        refreshRecipeVersions(queryClient);
      }
    },
  });
}
