"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import {
  RECIPE_SEARCH_PAGE_SIZE,
  searchHiddenByGear,
  searchRecipes,
  type AlcoholicStatusFilter,
  type GearLabelledSearchResult,
  type Locale,
  type RecipeSearchResult,
  type SearchSort,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";

export interface UseRecipeSearchParams {
  query: string;
  statusFilter: AlcoholicStatusFilter | null;
  sort: SearchSort;
  /** Mocktails only mode (spec 0063 AC-5). Part of the query key. */
  mocktailsOnly: boolean;
  /** Spec 0075: label and filter by the caller's gear (either group set). Off by default (party planner and other out of scope lists). */
  useGear?: boolean;
  /** Spec 0075 AC-13: "off", or the gear row's updated_at. Part of the query key. */
  gearKey?: string;
  /** False while the mode is unknown, so no unflagged list is fetched (AC-19). */
  enabled: boolean;
  initialData?: RecipeSearchResult[];
}

export function recipeSearchQueryKey(
  query: string,
  statusFilter: AlcoholicStatusFilter | null,
  locale: Locale,
  sort: SearchSort,
  mocktailsOnly: boolean,
  gearKey = "off",
) {
  return [
    "recipes",
    "search",
    { query, statusFilter, locale, sort, mocktailsOnly, gearKey },
  ] as const;
}

/** A server rendered row carries no gear labels (spec 0075 AC-12). */
function withoutGear(recipe: RecipeSearchResult): GearLabelledSearchResult {
  return { ...recipe, missingTool: null, missingGlassFamily: null, hiddenByGear: 0 };
}

export function useRecipeSearch({
  query,
  statusFilter,
  sort,
  mocktailsOnly,
  useGear = false,
  gearKey = "off",
  enabled,
  initialData,
}: UseRecipeSearchParams) {
  const locale = useLocale() as Locale;

  return useInfiniteQuery({
    queryKey: recipeSearchQueryKey(query, statusFilter, locale, sort, mocktailsOnly, gearKey),
    queryFn: ({ pageParam }) =>
      searchRecipes(supabase, {
        query,
        statusFilter,
        pageLimit: RECIPE_SEARCH_PAGE_SIZE,
        pageOffset: pageParam,
        locale,
        sort,
        mocktailsOnly,
        useGear,
      }),
    enabled,
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length < RECIPE_SEARCH_PAGE_SIZE
        ? undefined
        : allPages.length * RECIPE_SEARCH_PAGE_SIZE,
    // Spec 0075 AC-13: the server list (no gear) seeds only the "off" key.
    initialData:
      initialData !== undefined && gearKey === "off"
        ? { pages: [initialData.map(withoutGear)], pageParams: [0] }
        : undefined,
  });
}

export interface UseGearHiddenProbeParams {
  query: string;
  statusFilter: AlcoholicStatusFilter | null;
  sort: SearchSort;
  mocktailsOnly: boolean;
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
  mocktailsOnly,
  gearKey,
  enabled,
}: UseGearHiddenProbeParams) {
  const locale = useLocale() as Locale;
  return useQuery({
    queryKey: [
      "recipes",
      "search",
      "gearProbe",
      { query, statusFilter, locale, sort, mocktailsOnly, gearKey },
    ] as const,
    queryFn: () =>
      searchHiddenByGear(supabase, { query, statusFilter, locale, sort, mocktailsOnly }),
    enabled,
  });
}
