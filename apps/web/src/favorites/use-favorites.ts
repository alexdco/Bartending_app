"use client";

import { infiniteQueryOptions, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import {
  FAVORITES_PAGE_SIZE,
  fetchFavoriteRecipeIds,
  fetchFavoriteRecipes,
  type Locale,
} from "@bartendingapp/shared";
import { useSession } from "@/auth/use-session";
import { supabase } from "@/lib/supabase";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";

export const favoriteRecipeIdsQueryKey = ["favorites", "ids"] as const;

export function favoriteRecipesQueryKey(locale: Locale, mocktailsOnly: boolean) {
  return ["favorites", "list", locale, { mocktailsOnly }] as const;
}

export function favoriteRecipeIdsQueryOptions() {
  return {
    queryKey: favoriteRecipeIdsQueryKey,
    queryFn: () => fetchFavoriteRecipeIds(supabase),
  };
}

/** The favorites list, shared by the Favorites page and the offline prefetch (spec 0086 AC-12). */
export function favoriteRecipesQueryOptions(locale: Locale, mocktailsOnly: boolean) {
  return infiniteQueryOptions({
    queryKey: favoriteRecipesQueryKey(locale, mocktailsOnly),
    queryFn: ({ pageParam }) =>
      fetchFavoriteRecipes(supabase, {
        pageLimit: FAVORITES_PAGE_SIZE,
        pageOffset: pageParam,
        locale,
        mocktailsOnly,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length < FAVORITES_PAGE_SIZE ? undefined : allPages.length * FAVORITES_PAGE_SIZE,
  });
}

export function useFavoriteRecipeIds() {
  return useQuery(favoriteRecipeIdsQueryOptions());
}

export function useFavoriteRecipes() {
  const locale = useLocale() as Locale;
  // Spec 0063 AC-5: unsafe favorites stay stored but are not returned.
  const { mocktailsOnly, ready } = useMocktailsQuery();
  // Wait for the guest session like usePantry does, so a first visit never
  // queries before the session exists (spec 0058).
  const { session } = useSession();

  return useInfiniteQuery({
    ...favoriteRecipesQueryOptions(locale, mocktailsOnly),
    enabled: session !== null && ready,
  });
}
