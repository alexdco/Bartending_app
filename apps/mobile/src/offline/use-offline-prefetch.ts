// Spec 0114 AC-5: once per 24 hours per user, saves the 50 most recent
// favorites for offline reading, even ones never opened on this phone, plus
// the active locale's glossary and the favorites' photos.
import { useEffect } from "react";
import { AppState } from "react-native";
import { Image } from "expo-image";
import { useIsRestoring, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  fetchFavoriteRecipeIds,
  idsDueForPrefetch,
  isPrefetchDue,
  prefetchedFavoriteIds,
  settledInBatches,
  type Locale,
  type RecipeDetail,
} from "@bartendingapp/shared";

import { useSession } from "@/auth/use-session";
import { glossaryQueryOptions } from "@/glossary/use-glossary";
import { useActiveLocale } from "@/i18n";
import { supabase } from "@/lib/supabase";
import { recipeDetailQueryKey, recipeDetailQueryOptions } from "@/recipes/use-recipe-detail";

import { setKeepSetFavoriteIds } from "./keep-set";
import { hasNetInfoReading } from "./netinfo-source";
import { readOfflineFavorites, writeOfflineFavorites } from "./offline-favorites-storage";
import { isOnlineNow } from "./online-status";
import { reportOfflineError } from "./report-offline-error";

/** After open or foreground, so the run stays off the startup path. */
const START_DELAY_MS = 3000;
const CONCURRENCY = 4;
const DETAIL_RETRY = 1;

/** One run at a time across the app, whatever re-renders or foregrounds happen. */
let running = false;

export interface FavoritesPrefetchInput {
  readonly queryClient: QueryClient;
  readonly userId: string;
  readonly locale: Locale;
  /** True while `userId` still owns the offline cache; checked before every write. */
  readonly isOwner: () => boolean;
}

/** When the saved copy in `locale` was fetched, or undefined when there is none. */
function savedAt(queryClient: QueryClient, id: string, locale: Locale): number | undefined {
  const key = recipeDetailQueryKey(id, locale);
  const detail = queryClient.getQueryData<RecipeDetail | null>(key);
  return detail ? queryClient.getQueryState(key)?.dataUpdatedAt : undefined;
}

/**
 * One prefetch run. The favorite IDs are stored (and put in the keep set)
 * before any detail is fetched, so the persist filter keeps what the run
 * saves. `fetchedAt` is written only when every detail fetch succeeded; a
 * failure is reported once per session and the run is tried again at the
 * next eligible time. Photos and the glossary are best effort.
 */
export async function runFavoritesPrefetch({
  queryClient,
  userId,
  locale,
  isOwner,
}: FavoritesPrefetchInput): Promise<void> {
  const previous = await readOfflineFavorites(userId);
  if (!isPrefetchDue(previous?.fetchedAt ?? null, Date.now())) return;

  const ids = prefetchedFavoriteIds(await fetchFavoriteRecipeIds(supabase));
  if (!isOwner()) return;

  if (ids.length === 0) {
    // Nothing to fetch, so the run is finished as it starts.
    await writeOfflineFavorites(userId, { ids: [], fetchedAt: new Date().toISOString() });
    if (isOwner()) setKeepSetFavoriteIds([]);
    return;
  }

  await writeOfflineFavorites(userId, { ids, fetchedAt: previous?.fetchedAt ?? null });
  if (!isOwner()) return;
  setKeepSetFavoriteIds(ids);

  // Every fetch is attempted, whatever fails.
  const due = idsDueForPrefetch(ids, (id) => savedAt(queryClient, id, locale), Date.now());
  const outcomes = await settledInBatches(due, CONCURRENCY, async (id) => {
    const detail = await queryClient.fetchQuery({
      ...recipeDetailQueryOptions(id, locale),
      retry: DETAIL_RETRY,
    });
    // Removed or hidden since it was favorited: no saved copy in any locale.
    if (detail === null) queryClient.removeQueries({ queryKey: ["recipes", "detail", id] });
  });
  const failure = outcomes.find(
    (outcome): outcome is PromiseRejectedResult => outcome.status === "rejected",
  );

  await queryClient.prefetchQuery(glossaryQueryOptions(locale));

  const photos = ids.flatMap((id) => {
    const url = queryClient.getQueryData<RecipeDetail | null>(
      recipeDetailQueryKey(id, locale),
    )?.imageUrl;
    return url ? [url] : [];
  });
  if (photos.length > 0) await Image.prefetch(photos, "disk").catch(() => false);

  if (failure) {
    reportOfflineError("prefetch", failure.reason);
    return;
  }
  if (isOwner()) {
    await writeOfflineFavorites(userId, { ids, fetchedAt: new Date().toISOString() });
  }
}

/**
 * Starts a run 3 seconds after the app opens or returns to the foreground,
 * once the saved cache has restored, NetInfo has reported at least once and
 * reads online, a session (guest or account) exists, and no run is going.
 * Whether one is due is decided by the stored `fetchedAt`.
 */
export function useOfflinePrefetch(cacheOwner: () => string | null): void {
  const queryClient = useQueryClient();
  const isRestoring = useIsRestoring();
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const locale = useActiveLocale();

  useEffect(() => {
    if (isRestoring || userId === null) return;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const start = () => {
      timer = null;
      if (running || !hasNetInfoReading() || !isOnlineNow()) return;
      running = true;
      runFavoritesPrefetch({
        queryClient,
        userId,
        locale,
        isOwner: () => cacheOwner() === userId,
      })
        .catch((error: unknown) => reportOfflineError("prefetch", error))
        .finally(() => {
          running = false;
        });
    };

    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(start, START_DELAY_MS);
    };

    schedule();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") schedule();
    });

    return () => {
      if (timer) clearTimeout(timer);
      subscription.remove();
    };
  }, [isRestoring, userId, locale, queryClient, cacheOwner]);
}
