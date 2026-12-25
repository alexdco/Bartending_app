import { useQuery } from "@tanstack/react-query";
import {
  CLASSICS_ROW_SIZE,
  fetchClassicRecipes,
  fetchActiveSeasonalCollection,
  fetchDrinkOfTheDay,
  fetchPopularByRegion,
  fetchRecipeRecommendations,
  fetchRecipesByIds,
  listPopularRegions,
  RECOMMENDATIONS_PAGE_SIZE,
} from "@bartendingapp/shared";
import { useActiveLocale } from "@/i18n";
import { supabase } from "@/lib/supabase";
import { getRecentlyViewedRecipeIds } from "@/recipes/recently-viewed-storage";
import { useMocktailsQuery } from "@/mocktails/mocktails-context";
import { useTasteProfileState } from "@/taste-profile/use-taste-profile";

const recentlyViewedIdsQueryKey = ["home", "recentlyViewedIds"] as const;

function useRecentlyViewedIds() {
  return useQuery({
    queryKey: recentlyViewedIdsQueryKey,
    queryFn: getRecentlyViewedRecipeIds,
  });
}

export function useHomeRecommendations() {
  const idsQuery = useRecentlyViewedIds();
  const recentRecipeIds = idsQuery.data ?? [];
  const locale = useActiveLocale();
  const { mocktailsOnly, ready } = useMocktailsQuery();
  // Spec 0081 AC-12, AC-21: ranked by the taste profile, refetched when it changes.
  const taste = useTasteProfileState();

  const recommendationsQuery = useQuery({
    queryKey: [
      "home",
      "recommendations",
      recentRecipeIds,
      locale,
      { mocktailsOnly, tasteKey: taste.tasteKey },
    ] as const,
    queryFn: () =>
      fetchRecipeRecommendations(supabase, {
        recentRecipeIds,
        pageLimit: RECOMMENDATIONS_PAGE_SIZE,
        locale,
        mocktailsOnly,
      }),
    enabled: idsQuery.isSuccess && ready && taste.settled,
  });

  return {
    ...recommendationsQuery,
    isPending: idsQuery.isPending || recommendationsQuery.isPending,
    error: idsQuery.error ?? recommendationsQuery.error,
  };
}

export function useHomeRecentlyViewed() {
  const idsQuery = useRecentlyViewedIds();
  const ids = idsQuery.data ?? [];
  const locale = useActiveLocale();
  const { mocktailsOnly, ready } = useMocktailsQuery();

  const recipesQuery = useQuery({
    queryKey: ["home", "recentlyViewed", ids, locale, { mocktailsOnly }] as const,
    queryFn: () => fetchRecipesByIds(supabase, ids, locale, { mocktailsOnly }),
    enabled: idsQuery.isSuccess && ids.length > 0 && ready,
  });

  return {
    ...recipesQuery,
    isPending: idsQuery.isPending || (ids.length > 0 && recipesQuery.isPending),
    error: idsQuery.error ?? recipesQuery.error,
    hasIds: ids.length > 0,
  };
}

export function useHomePopularRegions() {
  const { mocktailsOnly, ready } = useMocktailsQuery();

  return useQuery({
    queryKey: ["home", "popularRegions", { mocktailsOnly }] as const,
    queryFn: () => listPopularRegions(supabase, { mocktailsOnly }),
    enabled: ready,
  });
}

export function useHomePopularByRegion(region: string | null) {
  const locale = useActiveLocale();
  const { mocktailsOnly, ready } = useMocktailsQuery();

  return useQuery({
    queryKey: ["home", "popularByRegion", region, locale, { mocktailsOnly }] as const,
    queryFn: () => fetchPopularByRegion(supabase, region as string, locale, { mocktailsOnly }),
    enabled: region !== null && ready,
  });
}

const CLASSICS_STALE_TIME_MS = 10 * 60 * 1000;

// Spec 0038 AC-4: mounted only once recommendations succeeded empty, so the
// query is sent only then. Fame only changes on a tagging run, so a long
// staleTime.
export function useHomeClassics() {
  const locale = useActiveLocale();
  const { mocktailsOnly, ready } = useMocktailsQuery();

  return useQuery({
    queryKey: ["classic-recipes", locale, { mocktailsOnly }] as const,
    queryFn: () =>
      fetchClassicRecipes(supabase, { locale, limit: CLASSICS_ROW_SIZE, mocktailsOnly }),
    enabled: ready,
    staleTime: CLASSICS_STALE_TIME_MS,
  });
}

// Spec 0080 AC-1, AC-2: the daily card. The result depends only on the key
// (date, locale, mode), so it never goes stale; a new local date is a new key.
export function useHomeDrinkOfTheDay(localDate: string | null) {
  const locale = useActiveLocale();
  const { mocktailsOnly, ready } = useMocktailsQuery();

  return useQuery({
    queryKey: ["home", "drinkOfTheDay", localDate, locale, { mocktailsOnly }] as const,
    queryFn: () =>
      fetchDrinkOfTheDay(supabase, { localDate: localDate as string, locale, mocktailsOnly }),
    enabled: localDate !== null && ready,
    staleTime: Infinity,
  });
}

// Spec 0080 AC-5, AC-6: the seasonal row. Like the daily card, the result
// depends only on the key, so it never goes stale.
export function useHomeSeasonalCollection(localDate: string | null) {
  const locale = useActiveLocale();
  const { mocktailsOnly, ready } = useMocktailsQuery();

  return useQuery({
    queryKey: ["home", "seasonal", localDate, locale, { mocktailsOnly }] as const,
    queryFn: () =>
      fetchActiveSeasonalCollection(supabase, {
        localDate: localDate as string,
        locale,
        mocktailsOnly,
      }),
    enabled: localDate !== null && ready,
    staleTime: Infinity,
  });
}
