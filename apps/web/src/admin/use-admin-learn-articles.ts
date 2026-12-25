"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import {
  listAdminLearnArticles,
  type AdminLearnArticleCursor,
  type AdminLearnArticleFilters,
  type AdminLearnArticlePage,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";

/** Every successful save, archive, or delete invalidates this prefix (spec 0069). */
export const ADMIN_LEARN_ARTICLES_QUERY_KEY = ["admin-learn-articles"] as const;

export function useAdminLearnArticles(filters: AdminLearnArticleFilters) {
  return useInfiniteQuery({
    queryKey: [...ADMIN_LEARN_ARTICLES_QUERY_KEY, filters],
    queryFn: async ({ pageParam }): Promise<AdminLearnArticlePage> => {
      const { data, error } = await listAdminLearnArticles(supabase, {
        ...filters,
        cursor: pageParam,
      });
      if (error) throw new Error(error.reason);
      return data;
    },
    initialPageParam: undefined as AdminLearnArticleCursor | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}
