// The mobile query persister (spec 0114): one AsyncStorage entry,
// `offlineQueryCache`, holding TanStack's persisted client stamped with the
// user whose data it holds (AC-13, AC-14). Writes are throttled to one per
// second, leading and trailing, run one at a time, and are flushed when the
// app goes to the background.
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { PersistedClient, Persister } from "@tanstack/react-query-persist-client";
import { dropExpiredRecipeDetails, type OwnedPersistedClient } from "@bartendingapp/shared";
import { AppState } from "react-native";

import { getRecentlyViewedRecipeIds } from "@/recipes/recently-viewed-storage";
import { setKeepSetRecentIds } from "./keep-set";
import { reportOfflineError } from "./report-offline-error";

export const QUERY_CACHE_KEY = "offlineQueryCache";
/** Spec 0023's entry, in the old shape; removed now that this one replaces it (AC-14). */
const LEGACY_QUERY_CACHE_KEY = "bartenderModeQueryCache";
const WRITE_THROTTLE_MS = 1000;

/** AC-2: the persister's `maxAge`, and each saved recipe detail's own lifetime. */
export const OFFLINE_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

type StoredClient = OwnedPersistedClient<PersistedClient>;

export interface OwnedPersisterOptions {
  /** The signed in user right now, or null while unknown. */
  readonly getOwner: () => string | null;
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

export function createOwnedAsyncStoragePersister(options: OwnedPersisterOptions): Persister {
  let pending: PersistedClient | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let writes: Promise<void> = Promise.resolve();
  // AC-13: the stamp is never overwritten with null while the user is unknown.
  let stamp: string | null = null;

  const owner = (): string | null => {
    stamp = options.getOwner() ?? stamp;
    return stamp;
  };

  // One write in flight at a time, so an older write never lands after a newer one.
  const enqueueWrite = (client: PersistedClient): void => {
    const stored: StoredClient = { client, userId: owner() };
    writes = writes.then(() =>
      AsyncStorage.setItem(QUERY_CACHE_KEY, JSON.stringify(stored)).catch((error: unknown) =>
        reportOfflineError("persist-write", error),
      ),
    );
  };

  const flush = (): void => {
    if (timer) clearTimeout(timer);
    timer = null;
    const client = pending;
    pending = null;
    if (client) enqueueWrite(client);
  };

  // A recipe opened and the app sent to the background within the throttle
  // window would otherwise lose its last write.
  AppState.addEventListener("change", (state) => {
    if (state !== "active") flush();
  });

  return {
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
      AsyncStorage.removeItem(LEGACY_QUERY_CACHE_KEY).catch(() => undefined);
      // The keep set loads here, before the provider subscribes any write,
      // so the first write after startup already prunes correctly (AC-4).
      const [stored, recentIds] = await Promise.all([readStored(), getRecentlyViewedRecipeIds()]);
      setKeepSetRecentIds(recentIds);
      if (!stored) return undefined;
      stamp = stored.userId;
      return dropExpiredRecipeDetails(stored.client, Date.now(), OFFLINE_CACHE_MAX_AGE_MS);
    },
    removeClient: () => AsyncStorage.removeItem(QUERY_CACHE_KEY).catch(() => undefined),
  };
}
