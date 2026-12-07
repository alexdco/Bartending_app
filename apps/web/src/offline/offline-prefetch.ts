// Pure rules for the favorites prefetch (spec 0086 AC-12): when it is due,
// how many list pages cover the 50 most recent favorites, and which recipe
// details are still missing.
import { OFFLINE_FAVORITES_LIMIT } from "./persist-keys";

export const PREFETCH_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** `localStorage` key holding the ISO time of a user's last completed prefetch. */
export const prefetchStampKey = (userId: string): string => `offlinePrefetchAt:${userId}`;

/**
 * Due when there is no readable stamp, when 24 hours have passed, or when
 * the stamp is in the future (a clock moved back), so a bad stamp never
 * blocks the prefetch for good.
 */
export function isPrefetchDue(lastRunIso: string | null, now: number): boolean {
  if (lastRunIso === null) return true;
  const last = Date.parse(lastRunIso);
  if (Number.isNaN(last) || last > now) return true;
  return now - last >= PREFETCH_INTERVAL_MS;
}

/** The most recent favorites the prefetch covers, given IDs newest first. */
export const prefetchedFavoriteIds = (favoriteIds: readonly string[]): readonly string[] =>
  favoriteIds.slice(0, OFFLINE_FAVORITES_LIMIT);

/**
 * List pages to load so they cover `count` favorites, never fewer than the
 * pages already loaded (a refetch loads exactly this many, so asking for
 * fewer would drop pages the Favorites page already showed).
 */
export function favoritesPagesToCover(
  count: number,
  pageSize: number,
  loadedPages: number,
): number {
  return Math.max(1, Math.ceil(count / pageSize), loadedPages);
}

/** IDs whose detail is not saved yet. */
export const idsMissingDetail = (
  ids: readonly string[],
  isSaved: (id: string) => boolean,
): readonly string[] => ids.filter((id) => !isSaved(id));

/** Runs `task` over `items`, at most `size` at a time; the first failure rejects. */
export async function inBatches<T>(
  items: readonly T[],
  size: number,
  task: (item: T) => Promise<unknown>,
): Promise<void> {
  for (let start = 0; start < items.length; start += size) {
    await Promise.all(items.slice(start, start + size).map(task));
  }
}
