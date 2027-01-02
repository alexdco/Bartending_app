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

const detailId = (query: PersistableQuery): string | null => {
  const id = query.queryKey[2];
  return isRecipeDetailKey(query.queryKey) && typeof id === "string" ? id : null;
};

/**
 * Spec 0114 AC-4: one locale per saved recipe. Of the detail copies sharing
 * an ID, only the one with the newest `dataUpdatedAt` is kept (the first on a
 * tie). Other queries pass through untouched.
 */
export function keepNewestLocalePerRecipe<C extends ClientWithQueries>(client: C): C {
  const queries = client.clientState.queries;
  const updatedAt = (query: PersistableQuery): number => query.state.dataUpdatedAt ?? 0;
  return filterQueries(client, (query) => {
    const id = detailId(query);
    if (id === null) return true;
    const index = queries.indexOf(query);
    return queries.every((other, otherIndex) => {
      if (other === query || detailId(other) !== id) return true;
      return otherIndex > index
        ? updatedAt(other) <= updatedAt(query)
        : updatedAt(other) < updatedAt(query);
    });
  });
}

// ---------------------------------------------------------------------------
// Reading saved copies offline (spec 0114 AC-11, AC-12)

/** One cached recipe detail copy: its ID and locale (from the query key) and its data. */
export interface SavedDetailEntry<T> {
  readonly id: string;
  readonly locale: string;
  readonly detail: T | null | undefined;
}

/** The copy to show, and the locale it is in. */
export interface PickedDetail<T> {
  readonly detail: T;
  readonly locale: string;
}

const FALLBACK_LOCALE = "en";

/**
 * AC-11: the best saved copy of one recipe: the current locale, else English,
 * else the first other saved locale. Copies with no data, or `null` data
 * (recipe not found), are never picked.
 */
export function pickSavedDetail<T>(
  entries: readonly Omit<SavedDetailEntry<T>, "id">[],
  locale: string,
): PickedDetail<T> | null {
  const held = entries.flatMap((entry) =>
    entry.detail === null || entry.detail === undefined
      ? []
      : [{ detail: entry.detail, locale: entry.locale }],
  );
  return (
    held.find((entry) => entry.locale === locale) ??
    held.find((entry) => entry.locale === FALLBACK_LOCALE) ??
    held[0] ??
    null
  );
}

/** Turns a cached `["recipes","detail",id,locale]` key and its data into an entry, or null. */
export function savedDetailEntry<T>(
  queryKey: readonly unknown[],
  detail: T | null | undefined,
): SavedDetailEntry<T> | null {
  const [, , id, locale] = queryKey;
  return isRecipeDetailKey(queryKey) && typeof id === "string" && typeof locale === "string"
    ? { id, locale, detail }
    : null;
}

/** The fields the saved list reads from a recipe detail. */
export interface SavedRecipeFields {
  readonly id: string;
  readonly name: string;
  readonly imageUrl: string | null;
  readonly mocktailSafe: boolean;
}

export interface SavedRecipeListItem {
  readonly id: string;
  readonly name: string;
  readonly imageUrl: string | null;
}

/**
 * AC-12: one item per saved recipe, its copy picked by `pickSavedDetail`, in
 * recently viewed order first, then favorites order, then any other saved
 * recipe. In mocktails only mode a recipe whose `mocktailSafe` is false is
 * left out.
 */
export function savedRecipeList<T extends SavedRecipeFields>(
  entries: readonly SavedDetailEntry<T>[],
  recentIds: readonly string[],
  favoriteIds: readonly string[],
  locale: string,
  mocktailsOnly: boolean,
): readonly SavedRecipeListItem[] {
  const savedIds = [...new Set(entries.map((entry) => entry.id))];
  const ordered = [...new Set([...recentIds, ...favoriteIds, ...savedIds])];
  return ordered.flatMap((id) => {
    const picked = pickSavedDetail(
      entries.filter((entry) => entry.id === id),
      locale,
    );
    if (picked === null || (mocktailsOnly && !picked.detail.mocktailSafe)) return [];
    const { name, imageUrl } = picked.detail;
    return [{ id, name, imageUrl }];
  });
}

// ---------------------------------------------------------------------------
// Owner stamp (spec 0114 AC-13)

/**
 * The AsyncStorage key supabase-js keeps its session under when no
 * `storageKey` is passed: `sb-<project ref>-auth-token`. Null for a URL that
 * can't be parsed.
 */
export function supabaseAuthStorageKey(supabaseUrl: string): string | null {
  try {
    return `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
  } catch {
    return null;
  }
}

const stringAt = (value: unknown, ...path: readonly string[]): string | null => {
  const found = path.reduce<unknown>(
    (node, segment) =>
      typeof node === "object" && node !== null
        ? (node as Record<string, unknown>)[segment]
        : undefined,
    value,
  );
  return typeof found === "string" && found !== "" ? found : null;
};

/**
 * The user ID inside a stored Supabase session entry, read with no token
 * refresh, so it works offline and with an expired token. Null when there is
 * no entry or it can't be read. Tolerates the older `currentSession` wrapper.
 */
export function userIdFromStoredSession(raw: string | null): string | null {
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return stringAt(parsed, "user", "id") ?? stringAt(parsed, "currentSession", "user", "id");
  } catch {
    return null;
  }
}

export type OwnerChange =
  | { readonly kind: "none" }
  | { readonly kind: "adopt"; readonly owner: string }
  | { readonly kind: "clear"; readonly nextOwner: string | null };

/**
 * What an auth event does to the saved, user owned entries. Only
 * `SIGNED_OUT`, or a non null user that differs from the stamp, clears. A
 * null user (such as a null `INITIAL_SESSION`) changes nothing. With no stamp
 * yet, the first known user becomes the owner and nothing is removed.
 */
export function ownerChange(
  stamp: string | null,
  event: string,
  userId: string | null,
): OwnerChange {
  if (event === "SIGNED_OUT") return { kind: "clear", nextOwner: null };
  if (userId === null || userId === stamp) return { kind: "none" };
  return stamp === null ? { kind: "adopt", owner: userId } : { kind: "clear", nextOwner: userId };
}

/** The stored `offlineFavorites:<userId>` entry (spec 0114 AC-5). */
export interface OfflineFavorites {
  /** Up to 50 favorite IDs, newest first. */
  readonly ids: readonly string[];
  /** When the last prefetch run finished, or null before the first. */
  readonly fetchedAt: string | null;
}

export const offlineFavoritesKey = (userId: string): string => `offlineFavorites:${userId}`;

/** A stored `offlineFavorites` entry, or null when it is missing or malformed. */
export function parseOfflineFavorites(raw: string | null): OfflineFavorites | null {
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { ids, fetchedAt } = parsed as { ids?: unknown; fetchedAt?: unknown };
    if (!Array.isArray(ids) || !ids.every((id): id is string => typeof id === "string")) {
      return null;
    }
    return {
      ids: ids.slice(0, OFFLINE_FAVORITES_LIMIT),
      fetchedAt: typeof fetchedAt === "string" ? fetchedAt : null,
    };
  } catch {
    return null;
  }
}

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

/** Spec 0114 AC-5: a saved favorite older than this is fetched again by the daily run. */
export const FAVORITE_REFRESH_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Spec 0114 AC-5: the favorites the prefetch fetches, in order: those with no
 * saved copy (`savedAt` undefined) and those whose copy is at least 7 days
 * old. A copy stamped in the future (a clock moved back) counts as fresh.
 */
export const idsDueForPrefetch = (
  ids: readonly string[],
  savedAt: (id: string) => number | undefined,
  now: number,
): readonly string[] =>
  ids.filter((id) => {
    const at = savedAt(id);
    return at === undefined || now - at >= FAVORITE_REFRESH_AGE_MS;
  });

/**
 * Runs `task` over `items`, at most `size` at a time, attempting every item
 * whatever fails, and resolves with each outcome in order.
 */
export async function settledInBatches<T, R>(
  items: readonly T[],
  size: number,
  task: (item: T) => Promise<R>,
): Promise<readonly PromiseSettledResult<R>[]> {
  const batches = Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );
  return batches.reduce<Promise<readonly PromiseSettledResult<R>[]>>(
    async (done, batch) => [...(await done), ...(await Promise.allSettled(batch.map(task)))],
    Promise.resolve([]),
  );
}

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
