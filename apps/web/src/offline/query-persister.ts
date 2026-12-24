// The web query persister (spec 0086): IndexedDB through idb-keyval, one
// entry stamped with the user whose data it holds (AC-14, AC-16). Writes are
// throttled to about one per second, leading and trailing, and flushed when
// the page hides.
import { del, get, set } from "idb-keyval";
import type { PersistedClient, Persister } from "@tanstack/react-query-persist-client";
import { dropUserQueries, restorableClient, type OwnedPersistedClient } from "./persist-keys";
import { reportOfflineError } from "./report-offline-error";

export const QUERY_CACHE_KEY = "cocktailist-query-cache";
/** Spec 0023's localStorage entry, removed once now that IndexedDB holds the cache (AC-14). */
const LEGACY_LOCAL_STORAGE_KEY = "bartenderModeQueryCache";
const WRITE_THROTTLE_MS = 1000;

type StoredClient = OwnedPersistedClient<PersistedClient>;

export interface OwnedPersisterOptions {
  /** The user whose data the in memory cache holds, stamped on every write. */
  readonly getOwner: () => string | null;
  /** The signed in user right now, from the stored session (works offline). */
  readonly readCurrentUserId: () => Promise<string | null>;
  /** Called once per restore with the user the restored cache now belongs to. */
  readonly onRestoredOwner: (userId: string | null) => void;
}

function removeLegacyEntry(): void {
  try {
    window.localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
  } catch {
    // Storage blocked: there is nothing to clean up either.
  }
}

const writeStored = (stored: StoredClient): Promise<void> =>
  set(QUERY_CACHE_KEY, stored).catch((error: unknown) =>
    reportOfflineError("persist-write", error),
  );

const readStored = (): Promise<StoredClient | undefined> =>
  get<StoredClient>(QUERY_CACHE_KEY).catch((error: unknown) => {
    reportOfflineError("persist-write", error);
    return undefined;
  });

/**
 * AC-16: removes every user entry from IndexedDB now, stamping the entry for
 * `nextOwner`, so a user change that happens with the tab open never leaves
 * the previous user's data on disk until the next throttled write.
 */
export async function clearStoredUserQueries(nextOwner: string | null): Promise<void> {
  const stored = await readStored();
  if (stored) await writeStored({ client: dropUserQueries(stored.client), userId: nextOwner });
}

export function createOwnedIdbPersister(options: OwnedPersisterOptions): Persister {
  let pending: PersistedClient | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    const client = pending;
    pending = null;
    if (client) void writeStored({ client, userId: options.getOwner() });
  };

  // A page left within the throttle window would otherwise lose its last
  // write, such as a favorites page opened and closed in under a second.
  // Providers also renders on the server, where there is no window.
  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush();
    });
  }

  return {
    // Leading and trailing: the first change is written at once, later ones
    // within the window are coalesced into one write when it ends.
    persistClient: (client) => {
      if (timer) {
        pending = client;
        return;
      }
      void writeStored({ client, userId: options.getOwner() });
      timer = setTimeout(flush, WRITE_THROTTLE_MS);
    },
    restoreClient: async () => {
      removeLegacyEntry();
      const [stored, currentUserId] = await Promise.all([
        readStored(),
        options.readCurrentUserId().catch(() => null),
      ]);
      options.onRestoredOwner(currentUserId);
      if (!stored) return undefined;
      const restorable = restorableClient(stored, currentUserId);
      // A mismatch also clears the user entries on disk, not only in memory.
      if (restorable !== stored.client) {
        await writeStored({ client: restorable, userId: currentUserId });
      }
      return restorable;
    },
    removeClient: () => del(QUERY_CACHE_KEY).catch(() => undefined),
  };
}
