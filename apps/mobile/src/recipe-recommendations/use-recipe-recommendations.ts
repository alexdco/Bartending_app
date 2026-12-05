import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchRecipeRecommendations,
  RECOMMENDATIONS_PAGE_SIZE,
  type Locale,
} from "@bartendingapp/shared";
import { useActiveLocale } from "@/i18n";
import { supabase } from "@/lib/supabase";
import { useMocktailsQuery } from "@/mocktails/mocktails-context";
import { useTasteProfileState } from "@/taste-profile/use-taste-profile";
import {
  getRecentlyViewedRecipeIds,
  recordRecentlyViewedRecipe,
} from "@/recipes/recently-viewed-storage";

const recentlyViewedRecipeIdsQueryKey = ["recentlyViewedRecipeIds"] as const;

export function recommendationsQueryKey(
  currentRecipeId: string,
  recentRecipeIds: string[],
  pageOffset: number,
  locale: Locale,
  mocktailsOnly: boolean,
  tasteKey = "none",
) {
  // Spec 0063 AC-5: the mode is part of the key. Spec 0081 AC-21: a profile
  // save, edit, or reset changes tasteKey.
  return [
    "recommendations",
    currentRecipeId,
    recentRecipeIds,
    pageOffset,
    locale,
    { mocktailsOnly, tasteKey },
  ] as const;
}

export function useRecordRecentlyViewedRecipe(recipeId: string) {
  const queryClient = useQueryClient();

  useEffect(() => {
    recordRecentlyViewedRecipe(recipeId).then(() => {
      queryClient.invalidateQueries({ queryKey: recentlyViewedRecipeIdsQueryKey });
    });
  }, [recipeId, queryClient]);
}

function useRecentlyViewedRecipeIds() {
  return useQuery({
    queryKey: recentlyViewedRecipeIdsQueryKey,
    queryFn: getRecentlyViewedRecipeIds,
  });
}

export function useRecipeRecommendations(currentRecipeId: string, pageOffset = 0) {
  const recentRecipeIdsQuery = useRecentlyViewedRecipeIds();
  const recentRecipeIds = recentRecipeIdsQuery.data ?? [];
  const locale = useActiveLocale();
  const { mocktailsOnly, ready } = useMocktailsQuery();
  // Spec 0081 AC-12: recommend_recipes ranks by the caller's taste profile.
  const taste = useTasteProfileState();

  const recommendationsQuery = useQuery({
    queryKey: recommendationsQueryKey(
      currentRecipeId,
      recentRecipeIds,
      pageOffset,
      locale,
      mocktailsOnly,
      taste.tasteKey,
    ),
    queryFn: () =>
      fetchRecipeRecommendations(supabase, {
        currentRecipeId,
        recentRecipeIds,
        pageLimit: RECOMMENDATIONS_PAGE_SIZE,
        pageOffset,
        locale,
        mocktailsOnly,
      }),
    enabled: recentRecipeIdsQuery.isSuccess && ready && taste.settled,
  });

  return {
    ...recommendationsQuery,
    isPending: recentRecipeIdsQuery.isPending || recommendationsQuery.isPending,
    error: recentRecipeIdsQuery.error ?? recommendationsQuery.error,
  };
}
