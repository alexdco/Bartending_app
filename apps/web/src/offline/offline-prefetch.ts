// Rules for the web favorites prefetch (spec 0086 AC-12). When it is due,
// which favorites it covers, which details are missing, and the batching
// live once in `@bartendingapp/shared` (spec 0114 AC-17); the stamp key and
// the favorites list paging are web's own.
export {
  idsMissingDetail,
  inBatches,
  isPrefetchDue,
  PREFETCH_INTERVAL_MS,
  prefetchedFavoriteIds,
} from "@bartendingapp/shared";

/** `localStorage` key holding the ISO time of a user's last completed prefetch. */
export const prefetchStampKey = (userId: string): string => `offlinePrefetchAt:${userId}`;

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
