"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchIngredientCategories, type IngredientCategoryMap } from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";

// Catalog categories for the calculator's linked rows (spec 0113 AC-8), read
// fresh by id. The previous map stays while a new pick loads, so other rows
// never flicker back to uncategorized; on error or offline the rows with no
// known category show uncategorized.

const EMPTY: IngredientCategoryMap = new Map();
const CATEGORY_STALE_MS = 60 * 60 * 1000;

export function useIngredientCategories(ids: readonly string[]): IngredientCategoryMap {
  const sortedIds = [...new Set(ids)].sort();
  const query = useQuery({
    queryKey: ["ingredients", "categories", sortedIds],
    queryFn: () => fetchIngredientCategories(supabase, sortedIds),
    enabled: sortedIds.length > 0,
    staleTime: CATEGORY_STALE_MS,
    placeholderData: keepPreviousData,
  });
  return sortedIds.length === 0 ? EMPTY : (query.data ?? EMPTY);
}
