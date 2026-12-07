// Dependency free, so the kill switch stub (sw-stub.ts) bundles nothing else.

/** Every cache this feature owns starts with this, so the kill switch can find them (AC-19). */
export const CACHE_PREFIX = "cocktailist-";

/** Every cache the kill switch deletes, and only those (AC-19). */
export const offlineCacheNames = (names: readonly string[]): readonly string[] =>
  names.filter((name) => name.startsWith(CACHE_PREFIX));
