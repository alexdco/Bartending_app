// Which TanStack Query keys the web persister saves, and which belong to one
// user (spec 0086). The pure rules live once in `@bartendingapp/shared`
// (spec 0114 AC-17); this module binds them to web's key paths and web's
// choices: only successful queries are saved, and user data is dropped when
// no session can be read.
import {
  createPersistFilter as createSharedPersistFilter,
  dropQueriesOnPaths,
  isSuccessfulQuery,
  matchesKeyPaths,
  OFFLINE_FAVORITES_LIMIT,
  RECIPE_DETAIL_PATH,
  recipeKeepSet,
  restorableClient as sharedRestorableClient,
  type KeyPath,
  type OwnedPersistedClient,
  type PersistableQuery,
} from "@bartendingapp/shared";

export { matchesKeyPaths, OFFLINE_FAVORITES_LIMIT, recipeKeepSet };
export type { OwnedPersistedClient, PersistableQuery };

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

/** Key paths the persister saves. */
export const PERSISTED_KEY_PATHS: readonly KeyPath[] = [RECIPE_DETAIL_PATH, ...USER_KEY_PATHS];

export const isUserQueryKey = (queryKey: readonly unknown[]): boolean =>
  matchesKeyPaths(queryKey, USER_KEY_PATHS);

/**
 * Only successful queries on a persisted key path are written, and a recipe
 * detail only while its ID is in the keep set.
 */
export const createPersistFilter = (getKeepSet: () => ReadonlySet<string>) =>
  createSharedPersistFilter(PERSISTED_KEY_PATHS, getKeepSet, isSuccessfulQuery);

type ClientWithQueries = { clientState: { queries: readonly PersistableQuery[] } };

/** The persisted client with every user entry removed (AC-16). */
export const dropUserQueries = <C extends ClientWithQueries>(client: C): C =>
  dropQueriesOnPaths(client, USER_KEY_PATHS);

/**
 * AC-16: the persisted client as it may be restored for `currentUserId`.
 * User entries survive only when the stamp matches a readable session.
 */
export const restorableClient = <C extends ClientWithQueries>(
  stored: OwnedPersistedClient<C>,
  currentUserId: string | null,
): C => sharedRestorableClient(stored, currentUserId, USER_KEY_PATHS, { dropWhenUnknown: true });
