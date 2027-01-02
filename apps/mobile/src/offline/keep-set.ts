// Spec 0114 AC-4: which recipe details the persister may save. A module
// level snapshot, because the persist filter runs outside React and sees one
// query at a time. Until both halves have loaded from AsyncStorage, nothing
// is pruned, so an early write after startup never wipes saved recipes.
import { appendRecentlyViewed, RECENTLY_VIEWED_CAP, recipeKeepSet } from "@bartendingapp/shared";

interface KeepSetSnapshot {
  /** Null until loaded from AsyncStorage. */
  readonly recentIds: readonly string[] | null;
  /**
   * The owner's `offlineFavorites` IDs. Null until loaded, and null again
   * while no owner is known (no readable user and no stored stamp), so the
   * snapshot stays unloaded and nothing is pruned.
   */
  readonly favoriteIds: readonly string[] | null;
}

let snapshot: KeepSetSnapshot = { recentIds: null, favoriteIds: null };

/** The keep set, or null while either half has not loaded (prune nothing). */
export function currentKeepSet(): ReadonlySet<string> | null {
  const { recentIds, favoriteIds } = snapshot;
  return recentIds === null || favoriteIds === null ? null : recipeKeepSet(recentIds, favoriteIds);
}

/** The recently viewed IDs as last loaded or recorded; empty until loaded. */
export const keepSetRecentIds = (): readonly string[] => snapshot.recentIds ?? [];

/** The owner's offline favorite IDs; empty until loaded. */
export const keepSetFavoriteIds = (): readonly string[] => snapshot.favoriteIds ?? [];

/** Called once the recently viewed list has been read at startup. */
export function setKeepSetRecentIds(ids: readonly string[]): void {
  snapshot = { ...snapshot, recentIds: ids };
}

/**
 * Called with the owner's stored favorites (`[]` when the entry is missing),
 * by the prefetch before it fetches any detail, and with null when the owner
 * is cleared or unknown.
 */
export function setKeepSetFavoriteIds(ids: readonly string[] | null): void {
  snapshot = { ...snapshot, favoriteIds: ids };
}

/**
 * Called by `recordRecentlyViewedRecipe` before it touches storage, so a
 * recipe opened and then followed at once by killing the app is still saved.
 * Before the startup load the opened ID is kept anyway (nothing is pruned).
 */
export function addKeepSetRecentId(id: string): void {
  if (snapshot.recentIds === null) return;
  snapshot = {
    ...snapshot,
    recentIds: appendRecentlyViewed(snapshot.recentIds, id, RECENTLY_VIEWED_CAP),
  };
}
