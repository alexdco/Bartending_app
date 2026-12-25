import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
  RECIPE_SEARCH_PAGE_SIZE,
  searchHiddenByGear,
  searchRecipes,
  type AlcoholicStatusFilter,
  type Locale,
  type SearchSort,
} from "@bartendingapp/shared";
import { useActiveLocale } from "@/i18n";
import { supabase } from "@/lib/supabase";
import { useMocktailsQuery } from "@/mocktails/mocktails-context";

export interface UseRecipeSearchParams {
  query: string;
  statusFilter: AlcoholicStatusFilter | null;
  sort: SearchSort;
  /** Spec 0097 AC-3: the "Mocktail versions" chip. Part of the query key. */
  mocktailVersionOnly?: boolean;
  /** Spec 0075: label and filter by the caller's gear (either group set). Off by default (the party plan search and other out of scope lists). */
  useGear?: boolean;
  /** Spec 0075 AC-13: "off", or the gear row's updated_at. Part of the query key. */
  gearKey?: string;
  /** Spec 0081 AC-21: "none", or the taste profile's updated_at (For you only). Part of the query key. */
  tasteKey?: string;
  /** Off until there is something to search (the party plan search), or until gear settles (AC-12). Defaults to on. */
  enabled?: boolean;
}

export function recipeSearchQueryKey(
  query: string,
  statusFilter: AlcoholicStatusFilter | null,
  locale: Locale,
  sort: SearchSort,
  mocktailsOnly: boolean,
  gearKey = "off",
  tasteKey = "none",
  mocktailVersionOnly = false,
) {
  // Spec 0063 AC-5: the mode is part of the key.
  return [
    "recipes",
    "search",
    { query, statusFilter, locale, sort, mocktailsOnly, gearKey, tasteKey, mocktailVersionOnly },
  ] as const;
}

export function useRecipeSearch({
  query,
  statusFilter,
  sort,
  mocktailVersionOnly = false,
  useGear = false,
  gearKey = "off",
  tasteKey = "none",
  enabled = true,
}: UseRecipeSearchParams) {
  const locale = useActiveLocale();
  const { mocktailsOnly, ready } = useMocktailsQuery();
  // In the mode the status filter is ignored, whatever state holds (AC-5).
  const effectiveStatus = mocktailsOnly ? null : statusFilter;
  // Spec 0097 AC-2: the chip never applies in the mode.
  const effectiveMocktailVersion = !mocktailsOnly && mocktailVersionOnly;

  return useInfiniteQuery({
    queryKey: recipeSearchQueryKey(
      query,
      effectiveStatus,
      locale,
      sort,
      mocktailsOnly,
      gearKey,
      tasteKey,
      effectiveMocktailVersion,
    ),
    queryFn: ({ pageParam }) =>
      searchRecipes(supabase, {
        query,
        statusFilter: effectiveStatus,
        pageLimit: RECIPE_SEARCH_PAGE_SIZE,
        pageOffset: pageParam,
        locale,
        sort,
        mocktailsOnly,
        useGear,
        mocktailVersionOnly: effectiveMocktailVersion,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length < RECIPE_SEARCH_PAGE_SIZE
        ? undefined
        : allPages.length * RECIPE_SEARCH_PAGE_SIZE,
    enabled: ready && enabled,
  });
}

export interface UseGearHiddenProbeParams {
  query: string;
  statusFilter: AlcoholicStatusFilter | null;
  sort: SearchSort;
  /** Spec 0097 AC-3: the probe asks within the chip results too. */
  mocktailVersionOnly?: boolean;
  gearKey: string;
  /** Only for an empty page 1 with the gear filter on. */
  enabled: boolean;
}

/**
 * Spec 0075 AC-11: whether the gear filter hid every match on an empty page
 * 1 (the empty page carries no hidden_by_gear row). Keyed under the search
 * prefix, so a gear save invalidates it with the lists.
 */
export function useGearHiddenProbe({
  query,
  statusFilter,
  sort,
  mocktailVersionOnly = false,
  gearKey,
  enabled,
}: UseGearHiddenProbeParams) {
  const locale = useActiveLocale();
  const { mocktailsOnly } = useMocktailsQuery();
  const effectiveStatus = mocktailsOnly ? null : statusFilter;
  const effectiveMocktailVersion = !mocktailsOnly && mocktailVersionOnly;
  return useQuery({
    queryKey: [
      "recipes",
      "search",
      "gearProbe",
      {
        query,
        statusFilter: effectiveStatus,
        locale,
        sort,
        mocktailsOnly,
        mocktailVersionOnly: effectiveMocktailVersion,
        gearKey,
      },
    ] as const,
    queryFn: () =>
      searchHiddenByGear(supabase, {
        query,
        statusFilter: effectiveStatus,
        locale,
        sort,
        mocktailsOnly,
        mocktailVersionOnly: effectiveMocktailVersion,
      }),
    enabled,
  });
}
