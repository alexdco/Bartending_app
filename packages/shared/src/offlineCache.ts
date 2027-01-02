// Pure rules for the offline query cache both apps persist (spec 0086 on web,
// spec 0114 on mobile): which query keys are saved, which belong to one user,
// the recipe keep set, the owner restore filter, the favorites prefetch, and
// the offline mutation guard. Each app passes its own key paths and storage;
// nothing here touches storage, the network, or a framework (AC-17).

/** A query key prefix, such as `["recipes", "detail"]`. */
export type KeyPath = readonly string[];

/** Saved recipe details live under `["recipes", "detail", id, locale]`. */
export const RECIPE_DETAIL_PATH: KeyPath = ["recipes", "detail"];

/** How many favorites the keep set and the prefetch cover. */
export const OFFLINE_FAVORITES_LIMIT = 50;

export const startsWithPath = (queryKey: readonly unknown[], path: KeyPath): boolean =>
  path.every((segment, index) => queryKey[index] === segment);

export const matchesKeyPaths = (queryKey: readonly unknown[], paths: readonly KeyPath[]): boolean =>
  paths.some((path) => startsWithPath(queryKey, path));

export const isRecipeDetailKey = (queryKey: readonly unknown[]): boolean =>
  startsWithPath(queryKey, RECIPE_DETAIL_PATH);

/** Recently viewed plus the first 50 favorite IDs, or recently viewed only. */
export function recipeKeepSet(
  recentlyViewedIds: readonly string[],
  favoriteIds: readonly string[] | undefined,
): ReadonlySet<string> {
  return new Set([...recentlyViewedIds, ...(favoriteIds ?? []).slice(0, OFFLINE_FAVORITES_LIMIT)]);
}

export interface PersistableQuery {
  readonly queryKey: readonly unknown[];
  readonly state: {
    readonly status: string;
    readonly data?: unknown;
    readonly dataUpdatedAt?: number;
  };
}

/**
 * Builds a `shouldDehydrateQuery`: a query is written when `isSaveable`
 * accepts it and its key is on a persisted path, and a recipe detail only
 * while its ID is in the keep set. The keep set is read per call, since the
 * filter sees one query at a time. A `null` keep set means it has not loaded
 * yet, and then no recipe detail is pruned (spec 0114 AC-4).
 */
export const createPersistFilter =
  (
    paths: readonly KeyPath[],
    getKeepSet: () => ReadonlySet<string> | null,
    isSaveable: (query: PersistableQuery) => boolean,
  ) =>
  (query: PersistableQuery): boolean => {
    if (!isSaveable(query)) return false;
    if (!matchesKeyPaths(query.queryKey, paths)) return false;
    if (!isRecipeDetailKey(query.queryKey)) return true;
    const id = query.queryKey[2];
    if (typeof id !== "string") return false;
    const keepSet = getKeepSet();
    return keepSet === null || keepSet.has(id);
  };

/** Web's rule: only a query TanStack reports as a success. */
export const isSuccessfulQuery = (query: PersistableQuery): boolean =>
  query.state.status === "success";

/**
 * Mobile's rule: any query holding data, since an offline refetch flips a
 * query that still holds data to "error". A recipe detail whose data is
 * `null` (recipe not found) is never saved (spec 0114 AC-4).
 */
export const isDataHoldingQuery = (query: PersistableQuery): boolean =>
  query.state.data !== undefined &&
  !(isRecipeDetailKey(query.queryKey) && query.state.data === null);

interface ClientWithQueries {
  readonly clientState: { readonly queries: readonly PersistableQuery[] };
}

/** The stored shape: TanStack's persisted client plus the owner stamp. */
export interface OwnedPersistedClient<C> {
  readonly client: C;
  readonly userId: string | null;
}

/** The persisted client with every query for which `keep` is false removed. */
export function filterQueries<C extends ClientWithQueries>(
  client: C,
  keep: (query: PersistableQuery) => boolean,
): C {
  return {
    ...client,
    clientState: { ...client.clientState, queries: client.clientState.queries.filter(keep) },
  };
}

/** The persisted client with every query on `paths` removed. */
export const dropQueriesOnPaths = <C extends ClientWithQueries>(
  client: C,
  paths: readonly KeyPath[],
): C => filterQueries(client, (query) => !matchesKeyPaths(query.queryKey, paths));

export interface RestoreOptions {
  /**
   * Web drops user data when no session can be read. Mobile keeps it, since a
   * token that expired offline can leave no readable user (spec 0114 AC-13).
   */
  readonly dropWhenUnknown: boolean;
}

/**
 * The persisted client as it may be restored for `currentUserId`: user
 * entries (`userPaths`) survive when the stamp matches the current user, or,
 * with `dropWhenUnknown` off, when no current user can be read.
 */
export function restorableClient<C extends ClientWithQueries>(
  stored: OwnedPersistedClient<C>,
  currentUserId: string | null,
  userPaths: readonly KeyPath[],
  { dropWhenUnknown }: RestoreOptions,
): C {
  if (currentUserId === null) {
    return dropWhenUnknown ? dropQueriesOnPaths(stored.client, userPaths) : stored.client;
  }
  return stored.userId === currentUserId
    ? stored.client
    : dropQueriesOnPaths(stored.client, userPaths);
}

/**
 * Spec 0114 AC-2: TanStack checks `maxAge` against the whole snapshot's last
 * write, so each recipe detail is also dropped at restore once its own data
 * is older than `maxAgeMs`.
 */
export const dropExpiredRecipeDetails = <C extends ClientWithQueries>(
  client: C,
  now: number,
  maxAgeMs: number,
): C =>
  filterQueries(
    client,
    (query) =>
      !isRecipeDetailKey(query.queryKey) || now - (query.state.dataUpdatedAt ?? 0) <= maxAgeMs,
  );

// ---------------------------------------------------------------------------
// Favorites prefetch

export const PREFETCH_INTERVAL_MS = 24 * 60 * 60 * 1000;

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

// ---------------------------------------------------------------------------
// Offline mutation guard

/** The error a guarded mutation fails with while offline. Its message is the key. */
export const OFFLINE_ERROR_MESSAGE = "offline";

const OFFLINE_ERROR_NAME = "OfflineError";

export const offlineError = (): Error =>
  Object.assign(new Error(OFFLINE_ERROR_MESSAGE), { name: OFFLINE_ERROR_NAME });

export const isOfflineError = (error: unknown): boolean =>
  error instanceof Error && error.name === OFFLINE_ERROR_NAME;

/**
 * Runs `run` only while `isOnline()`; offline it fails at once with
 * `offlineError()`, so TanStack's `onError` rolls back any optimistic change.
 */
export const whenOnline = <TResult>(
  run: () => Promise<TResult>,
  isOnline: () => boolean,
): Promise<TResult> => (isOnline() ? run() : Promise.reject(offlineError()));

/**
 * TanStack's default `networkMode: "online"` pauses a mutation offline and
 * runs it on reconnect. `"always"` lets the guard refuse it instead, so
 * nothing is queued.
 */
export const offlineGuarded = { networkMode: "always" } as const;
