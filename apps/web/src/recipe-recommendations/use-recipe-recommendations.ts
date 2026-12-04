"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import {
  fetchRecipeRecommendations,
  RECOMMENDATIONS_PAGE_SIZE,
  type Locale,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import {
  getRecentlyViewedRecipeIds,
  recordRecentlyViewedRecipe,
} from "@/recipes/recently-viewed-storage";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";
import { useTasteProfileState } from "@/taste-profile/use-taste-profile";

export function recommendationsQueryKey(
  currentRecipeId: string,
  recentRecipeIds: string[],
  pageOffset: number,
  locale: Locale,
  mocktailsOnly: boolean,
  tasteKey = "none",
) {
  return [
    "recommendations",
    currentRecipeId,
    recentRecipeIds,
    pageOffset,
    locale,
    // Spec 0081 AC-21: a profile save, edit, or reset changes tasteKey.
    { mocktailsOnly, tasteKey },
  ] as const;
}

export function useRecordRecentlyViewedRecipe(recipeId: string) {
  useEffect(() => {
    recordRecentlyViewedRecipe(recipeId);
  }, [recipeId]);
}

export function useRecipeRecommendations(currentRecipeId: string, pageOffset = 0) {
  const [recentRecipeIds] = useState(() => getRecentlyViewedRecipeIds());
  const locale = useLocale() as Locale;
  // Spec 0063 AC-5: more like this and recommendations hold only safe recipes.
  const { mocktailsOnly, ready } = useMocktailsQuery();
  // Spec 0081 AC-12: recommend_recipes ranks by the caller's taste profile.
  const taste = useTasteProfileState();

  return useQuery({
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
    enabled: ready && taste.settled,
  });
}
