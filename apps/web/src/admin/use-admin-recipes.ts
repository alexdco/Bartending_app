"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import {
  ADMIN_RECIPES_PAGE_SIZE,
  fetchAdminRecipes,
  type AdminMethodFilter,
  type AdminRecipeSort,
  type AdminRecipeStatus,
  type AdminRecipeSummary,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { addedRange } from "./added-range";

export interface AdminRecipeFilters {
  readonly query: string;
  readonly status: AdminRecipeStatus;
  readonly sort: AdminRecipeSort;
  /** From the `method` URL param (spec 0090 AC-7). */
  readonly method: AdminMethodFilter;
  /** YYYY-MM-DD from a date input, or "" for no lower bound. */
  readonly addedFrom: string;
  /** YYYY-MM-DD from a date input, inclusive, or "" for no upper bound. */
  readonly addedTo: string;
}

export function adminRecipesQueryKey(filters: AdminRecipeFilters) {
  const { query, status, sort, method, addedFrom, addedTo } = filters;
  return ["recipes", "admin-list", status, query, sort, method, addedFrom, addedTo] as const;
}

interface AdminRecipesPage {
  recipes: AdminRecipeSummary[];
  hasMore: boolean;
}

export function useAdminRecipes(filters: AdminRecipeFilters) {
  const { query, status, sort, method } = filters;
  const range = addedRange(filters.addedFrom, filters.addedTo);
  return useInfiniteQuery({
    queryKey: adminRecipesQueryKey(filters),
    queryFn: ({ pageParam }): Promise<AdminRecipesPage> =>
      fetchAdminRecipes(supabase, {
        query,
        status,
        sort,
        method,
        ...range,
        pageLimit: ADMIN_RECIPES_PAGE_SIZE,
        offset: pageParam,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.hasMore ? allPages.length * ADMIN_RECIPES_PAGE_SIZE : undefined,
  });
}
