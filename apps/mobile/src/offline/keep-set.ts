// Spec 0114 AC-4: which recipe details the persister may save. A module
// level snapshot, because the persist filter runs outside React and sees one
// query at a time. Until the snapshot has loaded from AsyncStorage, nothing
// is pruned, so an early write after startup never wipes saved recipes.
import { appendRecentlyViewed, RECENTLY_VIEWED_CAP, recipeKeepSet } from "@bartendingapp/shared";

interface KeepSetSnapshot {
  /** Null until loaded from AsyncStorage. */
  readonly recentIds: readonly string[] | null;
}

let snapshot: KeepSetSnapshot = { recentIds: null };

/** The keep set, or null while it has not loaded (prune nothing). */
export function currentKeepSet(): ReadonlySet<string> | null {
  return snapshot.recentIds === null ? null : recipeKeepSet(snapshot.recentIds, undefined);
}

/** The recently viewed IDs as last loaded or recorded; empty until loaded. */
export const keepSetRecentIds = (): readonly string[] => snapshot.recentIds ?? [];

/** Called once the recently viewed list has been read at startup. */
export function setKeepSetRecentIds(ids: readonly string[]): void {
  snapshot = { ...snapshot, recentIds: ids };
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
