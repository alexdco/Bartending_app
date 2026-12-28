"use client";

import { useEffect } from "react";
import {
  useIsRestoring,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import { useLocale } from "next-intl";
import {
  FAVORITES_PAGE_SIZE,
  recipeImageUrl,
  type Locale,
  type RecipeDetail,
} from "@bartendingapp/shared";
import {
  favoriteRecipeIdsQueryOptions,
  favoriteRecipesQueryKey,
  favoriteRecipesQueryOptions,
} from "@/favorites/use-favorites";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";
import { recipeDetailQueryKey, recipeDetailQueryOptions } from "@/recipes/use-recipe-detail";
import {
  favoritesPagesToCover,
  idsMissingDetail,
  inBatches,
  isPrefetchDue,
  prefetchedFavoriteIds,
  prefetchStampKey,
} from "./offline-prefetch";

const CONCURRENCY = 4;
/**
 * `fetchQuery` doesn't retry by default, and the Supabase client no longer
 * retries reads itself (spec 0038 AC-6), so one brief network error would
 * sink the whole run. Three retries, the same as a `useQuery`.
 */
const PREFETCH_RETRY = 3;
/** Where `requestIdleCallback` doesn't exist (Safari), wait this long instead. */
const IDLE_FALLBACK_MS = 2000;

/** Prefetch runs at most once per page load, whatever re-renders happen. */
const ranThisLoad = new Set<string>();

function readStamp(userId: string): string | null {
  try {
    return window.localStorage.getItem(prefetchStampKey(userId));
  } catch {
    return null;
  }
}

function writeStamp(userId: string): void {
  try {
    window.localStorage.setItem(prefetchStampKey(userId), new Date().toISOString());
  } catch {
    // Best effort: without the stamp the prefetch just runs again next load.
  }
}

/** Spec 0086 data model: the stamp is user data, removed on sign out or user change. */
export function clearPrefetchStamp(userId: string): void {
  try {
    window.localStorage.removeItem(prefetchStampKey(userId));
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

function saveDataOn(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return connection?.saveData === true;
}

function whenIdle(run: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const handle = window.requestIdleCallback(run);
    return () => window.cancelIdleCallback(handle);
  }
  const timer = window.setTimeout(run, IDLE_FALLBACK_MS);
  return () => window.clearTimeout(timer);
}

/** Asks the worker for a card photo; it keeps it in the image cache (AC-15). Best effort. */
async function warmPhoto(url: string): Promise<void> {
  await fetch(url, { mode: "cors", credentials: "omit" }).catch(() => undefined);
}

/**
 * Loads the favorites list pages covering the 50 most recent favorites, each
 * of those recipes' details not yet saved, and their card photos. Returns
 * false when the user has no favorites (nothing ran, so no stamp).
 */
async function prefetchFavorites(
  queryClient: QueryClient,
  locale: Locale,
  mocktailsOnly: boolean,
): Promise<boolean> {
  const favoriteIds = await queryClient.fetchQuery({
    ...favoriteRecipeIdsQueryOptions(),
    retry: PREFETCH_RETRY,
  });
  const ids = prefetchedFavoriteIds(favoriteIds);
  if (ids.length === 0) return false;

  const loadedPages =
    queryClient.getQueryData<InfiniteData<unknown>>(favoriteRecipesQueryKey(locale, mocktailsOnly))
      ?.pages.length ?? 0;
  await queryClient.fetchInfiniteQuery({
    ...favoriteRecipesQueryOptions(locale, mocktailsOnly),
    pages: favoritesPagesToCover(ids.length, FAVORITES_PAGE_SIZE, loadedPages),
    retry: PREFETCH_RETRY,
  });

  const missing = idsMissingDetail(
    ids,
    (id) => queryClient.getQueryData(recipeDetailQueryKey(id, locale)) !== undefined,
  );
  await inBatches(missing, CONCURRENCY, (id) =>
    queryClient.fetchQuery({ ...recipeDetailQueryOptions(id, locale), retry: PREFETCH_RETRY }),
  );

  // Photos only help when a worker is there to keep them.
  if (navigator.serviceWorker?.controller) {
    const photos = ids.flatMap((id) => {
      const detail = queryClient.getQueryData<RecipeDetail | null>(
        recipeDetailQueryKey(id, locale),
      );
      const card = recipeImageUrl(detail?.imageUrl ?? null, "card");
      return card ? [card] : [];
    });
    await inBatches(photos, CONCURRENCY, warmPhoto);
  }

  return true;
}

/**
 * Spec 0086 AC-12: once per 24 hours per user on this browser, after an
 * online page load and when the browser is idle, saves the 50 most recent
 * favorites for offline use (current locale and mocktails mode only).
 * Skipped with Save-Data on. A failure is silent and retried on the next
 * eligible load.
 */
export function useOfflinePrefetch(userId: string | null): void {
  const queryClient = useQueryClient();
  const isRestoring = useIsRestoring();
  const locale = useLocale() as Locale;
  const { mocktailsOnly, ready } = useMocktailsQuery();

  useEffect(() => {
    if (isRestoring || !ready || userId === null || ranThisLoad.has(userId)) return;
    if (!navigator.onLine || saveDataOn() || !isPrefetchDue(readStamp(userId), Date.now())) {
      return;
    }

    return whenIdle(() => {
      if (ranThisLoad.has(userId)) return;
      ranThisLoad.add(userId);
      prefetchFavorites(queryClient, locale, mocktailsOnly)
        .then((ran) => {
          if (ran) writeStamp(userId);
        })
        .catch(() => undefined);
    });
  }, [isRestoring, ready, userId, queryClient, locale, mocktailsOnly]);
}
