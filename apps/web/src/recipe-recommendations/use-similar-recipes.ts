"use client";

import { useQuery } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import { fetchSimilarRecipes, similarRecipesQueryKey, type Locale } from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";
import { useTasteProfileState } from "@/taste-profile/use-taste-profile";

/**
 * Spec 0081 AC-17, AC-18: the "Similar drinks" row. similar_recipes takes
 * no session, but the taste nudge reads the caller's profile, so the query
 * waits for the profile to settle (one fetch, no reorder) and refetches when
 * its tasteKey changes (AC-21).
 */
export function useSimilarRecipes(recipeId: string) {
  const locale = useLocale() as Locale;
  const { mocktailsOnly, ready } = useMocktailsQuery();
  const taste = useTasteProfileState();

  const query = useQuery({
    queryKey: similarRecipesQueryKey(recipeId, locale, mocktailsOnly, taste.tasteKey),
    queryFn: async () => {
      const result = await fetchSimilarRecipes(supabase, { recipeId, locale, mocktailsOnly });
      if (!result.ok) throw result.cause ?? new Error(result.error);
      return result.value;
    },
    enabled: ready && taste.settled,
  });

  return { ...query, hasTasteProfile: taste.status === "exists" };
}
