// Which TanStack Query keys the web persister saves, and which belong to one
// user (spec 0086). Matched on key paths rather than on queryKey[0] alone, so
// recipe search and every other `recipes` key stay in memory only. Pure, so
// the same matcher drives saving, restoring, and sign out clearing.

type KeyPath = readonly string[];

/** Key paths holding one user's data (AC-16). Public recipe details are not among them. */
export const USER_KEY_PATHS: readonly KeyPath[] = [
  ["favorites", "ids"],
  ["favorites", "list"],
  ["pantry"],
  ["gear"],
  ["profile"],
  ["bar-service-data"],
  ["quick-build-recipe"],
];

const RECIPE_DETAIL_PATH: KeyPath = ["recipes", "detail"];

/** Key paths the persister saves. */
export const PERSISTED_KEY_PATHS: readonly KeyPath[] = [RECIPE_DETAIL_PATH, ...USER_KEY_PATHS];

/** How many favorites the keep set and the prefetch cover (AC-12, AC-13). */
export const OFFLINE_FAVORITES_LIMIT = 50;

const startsWithPath = (queryKey: readonly unknown[], path: KeyPath): boolean =>
  path.every((segment, index) => queryKey[index] === segment);

export const matchesKeyPaths = (queryKey: readonly unknown[], paths: readonly KeyPath[]): boolean =>
  paths.some((path) => startsWithPath(queryKey, path));

export const isUserQueryKey = (queryKey: readonly unknown[]): boolean =>
  matchesKeyPaths(queryKey, USER_KEY_PATHS);

/**
 * AC-13: recently viewed (up to 20) plus the first 50 favorite IDs, or
 * recently viewed only when there are no favorite IDs.
 */
export function recipeKeepSet(
  recentlyViewedIds: readonly string[],
  favoriteIds: readonly string[] | undefined,
): ReadonlySet<string> {
  return new Set([...recentlyViewedIds, ...(favoriteIds ?? []).slice(0, OFFLINE_FAVORITES_LIMIT)]);
}

export interface PersistableQuery {
  readonly queryKey: readonly unknown[];
  readonly state: { readonly status: string };
}

/**
 * Only successful queries on a persisted key path are written, and a recipe
 * detail only while its ID is in the keep set. The keep set is read per
 * call, since shouldDehydrateQuery sees one query at a time.
 */
export const createPersistFilter =
  (getKeepSet: () => ReadonlySet<string>) =>
  (query: PersistableQuery): boolean => {
    if (query.state.status !== "success") return false;
    if (!matchesKeyPaths(query.queryKey, PERSISTED_KEY_PATHS)) return false;
    if (!startsWithPath(query.queryKey, RECIPE_DETAIL_PATH)) return true;
    const id = query.queryKey[2];
    return typeof id === "string" && getKeepSet().has(id);
  };

/** The stored shape the persister writes: TanStack's client plus the owner stamp (AC-16). */
export interface OwnedPersistedClient<
  C extends { clientState: { queries: readonly PersistableQuery[] } },
> {
  readonly client: C;
  readonly userId: string | null;
}

/** The persisted client with every user entry removed (AC-16). */
export function dropUserQueries<
  C extends { clientState: { queries: readonly PersistableQuery[] } },
>(client: C): C {
  return {
    ...client,
    clientState: {
      ...client.clientState,
      queries: client.clientState.queries.filter((query) => !isUserQueryKey(query.queryKey)),
    },
  };
}

/**
 * AC-16: the persisted client as it may be restored for `currentUserId`.
 * User entries survive only when the stamp matches a readable session.
 */
export function restorableClient<
  C extends { clientState: { queries: readonly PersistableQuery[] } },
>(stored: OwnedPersistedClient<C>, currentUserId: string | null): C {
  return currentUserId !== null && stored.userId === currentUserId
    ? stored.client
    : dropUserQueries(stored.client);
}
