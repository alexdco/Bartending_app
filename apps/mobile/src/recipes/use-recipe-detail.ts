import { useIsRestoring, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchRecipeDetail,
  pickSavedDetail,
  savedDetailEntry,
  type Locale,
  type RecipeDetail,
} from "@bartendingapp/shared";
import { useActiveLocale } from "@/i18n";
import { supabase } from "@/lib/supabase";
import { isOnlineNow, useIsOnline } from "@/offline/online-status";

/** TanStack's default number of retries, kept while online. */
const ONLINE_RETRIES = 3;

export function recipeDetailQueryKey(id: string, locale: Locale) {
  return ["recipes", "detail", id, locale] as const;
}

/** The recipe detail query's key and fetch, shared by the screen and the favorites prefetch. */
export const recipeDetailQueryOptions = (id: string, locale: Locale) => ({
  queryKey: recipeDetailQueryKey(id, locale),
  queryFn: () => fetchRecipeDetail(supabase, id, locale),
});

export function useRecipeDetail(id: string, { enabled = true }: { enabled?: boolean } = {}) {
  const locale = useActiveLocale();

  return useQuery({
    ...recipeDetailQueryOptions(id, locale),
    enabled,
    // Spec 0114 AC-6: offline, a recipe with no saved copy fails at once
    // instead of after the default retries.
    retry: (failureCount) => isOnlineNow() && failureCount < ONLINE_RETRIES,
    // AC-3: with `networkMode: "always"` TanStack leaves this off, so a saved
    // copy would not refresh when the network returns.
    refetchOnReconnect: true,
  });
}

/** A recipe as the reading screens show it, online or from a saved copy (spec 0114). */
export interface RecipeDetailRead {
  /** The copy to show: undefined while there is none yet, null when the recipe doesn't exist. */
  readonly data: RecipeDetail | null | undefined;
  /** TanStack's status, reported as success whenever a copy is shown. */
  readonly status: "pending" | "error" | "success";
  readonly error: Error | null;
  /** Online and still loading, or the saved cache still restoring. Never true offline after restore. */
  readonly isPending: boolean;
  readonly refetch: () => void;
  readonly online: boolean;
  /** AC-11: the shown copy is a saved one in another locale. */
  readonly localeFallback: boolean;
  /** AC-10: offline with no saved copy in any locale, or the current copy is null. */
  readonly unavailableOffline: boolean;
}

/**
 * The recipe detail query plus its offline rules. Online it is the query as
 * is, so an error keeps Retry and never falls back to another locale. Offline,
 * with no copy in the current locale, it reads the best saved copy
 * (`pickSavedDetail`: current locale, else English, else any). Offline with no
 * copy, or with a `null` current copy (the duplicate redirect lookup can't
 * run), the recipe is not available offline.
 */
export function useRecipeDetailRead(id: string): RecipeDetailRead {
  const locale = useActiveLocale();
  const query = useRecipeDetail(id);
  const online = useIsOnline();
  const restoring = useIsRestoring();
  const queryClient = useQueryClient();
  const refetch = () => void query.refetch();

  const base = {
    error: query.error,
    refetch,
    online,
    localeFallback: false,
    unavailableOffline: false,
  };

  if (online || restoring) {
    return { ...base, data: query.data, status: query.status, isPending: query.isPending };
  }

  if (query.data !== undefined) {
    return {
      ...base,
      data: query.data,
      status: "success",
      isPending: false,
      unavailableOffline: query.data === null,
    };
  }

  const entries = queryClient
    .getQueriesData<RecipeDetail | null>({ queryKey: ["recipes", "detail", id] })
    .flatMap(([queryKey, detail]) => {
      const entry = savedDetailEntry(queryKey, detail);
      return entry === null ? [] : [entry];
    });
  const saved = pickSavedDetail(entries, locale);

  return saved === null
    ? { ...base, data: undefined, status: query.status, isPending: false, unavailableOffline: true }
    : {
        ...base,
        data: saved.detail,
        status: "success",
        isPending: false,
        localeFallback: saved.locale !== locale,
      };
}
