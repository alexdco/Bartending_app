"use client";

import { queryOptions, useQuery } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import { fetchRecipeDetail, type Locale } from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";

export function recipeDetailQueryKey(id: string, locale: Locale) {
  return ["recipes", "detail", id, locale] as const;
}

/** One recipe's detail query, shared by the page, the offline view, and the favorites prefetch. */
export function recipeDetailQueryOptions(id: string, locale: Locale) {
  return queryOptions({
    queryKey: recipeDetailQueryKey(id, locale),
    queryFn: () => fetchRecipeDetail(supabase, id, locale),
  });
}

export function useRecipeDetail(id: string, { enabled = true }: { enabled?: boolean } = {}) {
  const locale = useLocale() as Locale;

  return useQuery({ ...recipeDetailQueryOptions(id, locale), enabled });
}
