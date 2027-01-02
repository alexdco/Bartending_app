// The mobile query persister (spec 0114): one AsyncStorage entry,
// `offlineQueryCache`, holding TanStack's persisted client stamped with the
// user whose data it holds (AC-13, AC-14). Writes are throttled to one per
// second, leading and trailing, run one at a time, and are flushed when the
// app goes to the background.
//
// Saved recipe details belong to the stamped user. Restore drops them when
// the stored session names someone else, and an auth event that signs out or
// names a different user removes them from memory and disk (AC-13).
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { QueryClient } from "@tanstack/react-query";
import type { PersistedClient, Persister } from "@tanstack/react-query-persist-client";
import {
  dropExpiredRecipeDetails,
  dropQueriesOnPaths,
  keepNewestLocalePerRecipe,
  ownerChange,
  RECIPE_DETAIL_PATH,
  restorableClient,
  supabaseAuthStorageKey,
  userIdFromStoredSession,
  type KeyPath,
  type OwnedPersistedClient,
} from "@bartendingapp/shared";
import { AppState } from "react-native";

import { getRecentlyViewedRecipeIds } from "@/recipes/recently-viewed-storage";
import { setKeepSetFavoriteIds, setKeepSetRecentIds } from "./keep-set";
import { readOfflineFavorites, removeOfflineFavorites } from "./offline-favorites-storage";
import { reportOfflineError } from "./report-offline-error";

export const QUERY_CACHE_KEY = "offlineQueryCache";
/** Spec 0023's entry, in the old shape; removed now that this one replaces it (AC-14). */
const LEGACY_QUERY_CACHE_KEY = "bartenderModeQueryCache";
const WRITE_THROTTLE_MS = 1000;

/** AC-2: the persister's `maxAge`, and each saved recipe detail's own lifetime. */
export const OFFLINE_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** The persisted entries that belong to one user (Quick Build and bar data are unchanged). */
const USER_PATHS: readonly KeyPath[] = [RECIPE_DETAIL_PATH];

type StoredClient = OwnedPersistedClient<PersistedClient>;

export interface OwnedPersisterOptions {
  /** Saved recipe details are removed from here on a user change. */
  readonly queryClient: QueryClient;
}

export interface OwnedPersister {
  readonly persister: Persister;
  /** Feed every Supabase auth event here (AC-13). */
  readonly handleAuthEvent: (event: string, userId: string | null) => void;
  /** Call once the provider has hydrated the restored cache (its onSuccess and onError). */
  readonly markRestored: () => void;
  /** The user whose data the cache holds, or null while unknown (the prefetch writes only for them). */
  readonly owner: () => string | null;
}

interface AuthEvent {
  readonly event: string;
  readonly userId: string | null;
}

/** Restore's view of the owner after folding in the auth events seen so far. */
interface RestoreFold {
  readonly owner: string | null;
  /** Whether the previous owner's saved details must go. */
  readonly dropped: boolean;
  /** Users whose `offlineFavorites` entry must be removed. */
  readonly previous: readonly string[];
}

function isStoredClient(value: unknown): value is StoredClient {
  if (typeof value !== "object" || value === null) return false;
  const { client, userId } = value as { client?: unknown; userId?: unknown };
  return (
    typeof client === "object" && client !== null && (typeof userId === "string" || userId === null)
  );
}

async function readStored(): Promise<StoredClient | undefined> {
  try {
    const raw = await AsyncStorage.getItem(QUERY_CACHE_KEY);
    if (raw === null) return undefined;
    const parsed: unknown = JSON.parse(raw);
    if (isStoredClient(parsed)) return parsed;
    throw new Error("offlineQueryCache holds an unexpected shape");
  } catch (error) {
    // A corrupt or unreadable entry: start empty; the next write replaces it.
    reportOfflineError("persist-read", error);
    return undefined;
  }
}

/**
 * AC-13: the user inside the Supabase session entry supabase-js keeps in
 * AsyncStorage, read with no token refresh. Never `getSession()`, which can
 * retry a refresh offline for about 30 seconds. Null when it can't be read.
 */
export async function readStoredUserId(): Promise<string | null> {
  const key = supabaseAuthStorageKey(process.env.EXPO_PUBLIC_SUPABASE_URL ?? "");
  if (key === null) return null;
  try {
    return userIdFromStoredSession(await AsyncStorage.getItem(key));
  } catch {
    return null;
  }
}

export function createOwnedAsyncStoragePersister({
  queryClient,
}: OwnedPersisterOptions): OwnedPersister {
  let pending: PersistedClient | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  // Every storage write (cache writes, the scrub on a user change, removing
  // the previous user's favorites) runs on this one chain, one at a time, so
  // an older write never lands after a newer one.
  let queue: Promise<void> = Promise.resolve();
  // The user whose data the cache holds. Never overwritten with null while
  // the user is unknown; only a clear on SIGNED_OUT sets it to null.
  let stamp: string | null = null;
  // Auth events before the provider hydrated the restored cache. Those seen
  // by restore are folded into what it returns; the rest replay live after.
  let hydrated = false;
  let buffered: readonly AuthEvent[] = [];

  const enqueue = (op: () => Promise<void>): void => {
    queue = queue.then(op).catch((error: unknown) => reportOfflineError("persist-write", error));
  };

  const enqueueWrite = (client: PersistedClient): void => {
    // AC-4: one locale per saved recipe, the newest copy.
    const stored: StoredClient = { client: keepNewestLocalePerRecipe(client), userId: stamp };
    enqueue(() => AsyncStorage.setItem(QUERY_CACHE_KEY, JSON.stringify(stored)));
  };

  const cancelPending = (): void => {
    if (timer) clearTimeout(timer);
    timer = null;
    pending = null;
  };

  const flush = (): void => {
    const client = pending;
    cancelPending();
    if (client) enqueueWrite(client);
  };

  // The favorites half of the keep set, for the owner. No owner: it stays
  // unloaded, so nothing is pruned (AC-4). A load that resolves after the
  // owner changed is ignored.
  const loadFavorites = async (owner: string | null): Promise<void> => {
    setKeepSetFavoriteIds(null);
    if (owner === null) return;
    const entry = await readOfflineFavorites(owner);
    if (stamp === owner) setKeepSetFavoriteIds(entry?.ids ?? []);
  };

  // Removes the saved details left on disk, keeping everything else.
  const scrubStoredDetails = async (): Promise<void> => {
    const stored = await readStored();
    if (!stored) return;
    const scrubbed: StoredClient = {
      client: dropQueriesOnPaths(stored.client, USER_PATHS),
      userId: stamp,
    };
    await AsyncStorage.setItem(QUERY_CACHE_KEY, JSON.stringify(scrubbed));
  };

  // A live clear, after hydration: the pending throttled write goes first,
  // then memory, then disk, so the previous user's data can't come back.
  const clearOwner = (nextOwner: string | null): void => {
    const previous = stamp;
    cancelPending();
    stamp = nextOwner;
    queryClient.removeQueries({ queryKey: RECIPE_DETAIL_PATH });
    enqueue(async () => {
      await scrubStoredDetails();
      if (previous !== null) await removeOfflineFavorites(previous);
    });
    void loadFavorites(nextOwner);
  };

  const applyLive = ({ event, userId }: AuthEvent): void => {
    const change = ownerChange(stamp, event, userId);
    if (change.kind === "adopt") {
      stamp = change.owner;
      void loadFavorites(change.owner);
    } else if (change.kind === "clear") {
      clearOwner(change.nextOwner);
    }
  };

  // A recipe opened and the app sent to the background within the throttle
  // window would otherwise lose its last write.
  AppState.addEventListener("change", (state) => {
    if (state !== "active") flush();
  });

  const persister: Persister = {
    // Leading and trailing: the first change is written at once, later ones
    // within the window are coalesced into one write when it ends.
    persistClient: (client) => {
      if (timer) {
        pending = client;
        return;
      }
      enqueueWrite(client);
      timer = setTimeout(flush, WRITE_THROTTLE_MS);
    },
    restoreClient: async () => {
      enqueue(() => AsyncStorage.removeItem(LEGACY_QUERY_CACHE_KEY));
      const [stored, recentIds, currentUserId] = await Promise.all([
        readStored(),
        getRecentlyViewedRecipeIds(),
        readStoredUserId(),
      ]);
      setKeepSetRecentIds(recentIds);

      const storedOwner = stored?.userId ?? null;
      // A user read from the stored session decides; with none, the stamp is kept.
      stamp = currentUserId ?? storedOwner;
      const ownerGone = storedOwner !== null && storedOwner !== stamp;
      const replaced = stored
        ? restorableClient(stored, currentUserId, USER_PATHS, { dropWhenUnknown: false })
        : undefined;

      // Auth events that arrived while restore read storage apply here, to the
      // client before any screen sees it.
      const { owner, dropped, previous } = buffered.reduce<RestoreFold>(
        (acc, authEvent) => {
          const change = ownerChange(acc.owner, authEvent.event, authEvent.userId);
          if (change.kind === "adopt") return { ...acc, owner: change.owner };
          if (change.kind === "clear") {
            return {
              owner: change.nextOwner,
              dropped: true,
              previous: acc.owner === null ? acc.previous : [...acc.previous, acc.owner],
            };
          }
          return acc;
        },
        {
          owner: stamp,
          dropped: ownerGone,
          previous: ownerGone && storedOwner !== null ? [storedOwner] : [],
        },
      );
      buffered = [];
      stamp = owner;
      // The previous owner's details also leave the disk copy now, not at the next write.
      if (dropped) enqueue(scrubStoredDetails);
      previous.forEach((userId) => enqueue(() => removeOfflineFavorites(userId)));
      await loadFavorites(owner);

      if (!replaced) return undefined;
      const client = dropped ? dropQueriesOnPaths(replaced, USER_PATHS) : replaced;
      return dropExpiredRecipeDetails(client, Date.now(), OFFLINE_CACHE_MAX_AGE_MS);
    },
    removeClient: () => AsyncStorage.removeItem(QUERY_CACHE_KEY).catch(() => undefined),
  };

  return {
    persister,
    handleAuthEvent: (event, userId) => {
      if (hydrated) applyLive({ event, userId });
      else buffered = [...buffered, { event, userId }];
    },
    markRestored: () => {
      if (hydrated) return;
      hydrated = true;
      const late = buffered;
      buffered = [];
      late.forEach(applyLive);
    },
    owner: () => stamp,
  };
}
