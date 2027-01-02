import { useQuery } from "@tanstack/react-query";
import { fetchRecipeDetail, type Locale } from "@bartendingapp/shared";
import { useActiveLocale } from "@/i18n";
import { supabase } from "@/lib/supabase";
import { isOnlineNow } from "@/offline/online-status";

/** TanStack's default number of retries, kept while online. */
const ONLINE_RETRIES = 3;

export function recipeDetailQueryKey(id: string, locale: Locale) {
  return ["recipes", "detail", id, locale] as const;
}

export function useRecipeDetail(id: string, { enabled = true }: { enabled?: boolean } = {}) {
  const locale = useActiveLocale();

  return useQuery({
    queryKey: recipeDetailQueryKey(id, locale),
    queryFn: () => fetchRecipeDetail(supabase, id, locale),
    enabled,
    // Spec 0114 AC-6: offline, a recipe with no saved copy fails at once
    // instead of after the default retries.
    retry: (failureCount) => isOnlineNow() && failureCount < ONLINE_RETRIES,
    // AC-3: with `networkMode: "always"` TanStack leaves this off, so a saved
    // copy would not refresh when the network returns.
    refetchOnReconnect: true,
  });
}
