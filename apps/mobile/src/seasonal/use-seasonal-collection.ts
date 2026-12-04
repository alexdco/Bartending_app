import { useInfiniteQuery } from "@tanstack/react-query";
import { fetchSeasonalCollectionRecipes, type Locale } from "@bartendingapp/shared";
import { useActiveLocale } from "@/i18n";
import { supabase } from "@/lib/supabase";
import { useMocktailsQuery } from "@/mocktails/mocktails-context";

// Spec 0063 AC-5: the mode is part of the key.
export function seasonalRecipesQueryKey(slug: string, locale: Locale, mocktailsOnly: boolean) {
  return ["seasonal", "recipes", slug, locale, { mocktailsOnly }] as const;
}

// Spec 0080 AC-12, AC-14: a seasonal collection's drinks by fame_score, one
// page of 48 at a time, filtered in SQL in mocktails only mode. Waits until
// the mode is known so it never fetches (and paints) the full list first.
export function useSeasonalCollectionRecipes(slug: string) {
  const locale = useActiveLocale();
  const { mocktailsOnly, ready } = useMocktailsQuery();

  const query = useInfiniteQuery({
    queryKey: seasonalRecipesQueryKey(slug, locale, mocktailsOnly),
    queryFn: ({ pageParam }) =>
      fetchSeasonalCollectionRecipes(supabase, {
        slug,
        locale,
        mocktailsOnly,
        offset: pageParam,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.recipes.length, 0);
      return lastPage.recipes.length > 0 && loaded < lastPage.totalCount ? loaded : undefined;
    },
    enabled: ready && slug.length > 0,
  });

  return { ...query, mocktailsOnly };
}
