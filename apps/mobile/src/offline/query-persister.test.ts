import { QueryClient } from "@tanstack/react-query";
import type { PersistedClient } from "@tanstack/react-query-persist-client";
import { offlineFavoritesKey, supabaseAuthStorageKey } from "@bartendingapp/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0114: the owned AsyncStorage persister. AsyncStorage, AppState, and
// the error reporter are the mocked boundaries; the shared restore rules, the
// keep set, and the query cache are real.

const SUPABASE_URL = "https://abcd.supabase.co";
const SESSION_KEY = supabaseAuthStorageKey(SUPABASE_URL) ?? "";
const CACHE_KEY = "offlineQueryCache";
const LEGACY_KEY = "bartenderModeQueryCache";
const DAY = 24 * 60 * 60 * 1000;

const store = vi.hoisted(() => new Map<string, string>());
const storage = vi.hoisted(() => ({
  getItem: vi.fn(async (key: string) => store.get(key) ?? null),
  setItem: vi.fn(async (key: string, value: string) => {
    store.set(key, value);
  }),
  removeItem: vi.fn(async (key: string) => {
    store.delete(key);
  }),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: storage }));

const appState = vi.hoisted(() => ({ listeners: [] as ((state: string) => void)[] }));
vi.mock("react-native", () => ({
  AppState: {
    addEventListener: (_: string, listener: (state: string) => void) => {
      appState.listeners.push(listener);
      return { remove: () => undefined };
    },
  },
}));

const reports = vi.hoisted(() => ({ calls: [] as [string, unknown][] }));
vi.mock("./report-offline-error", () => ({
  reportOfflineError: (kind: string, error: unknown) => reports.calls.push([kind, error]),
}));

type Persister = typeof import("./query-persister");
type Keep = typeof import("./keep-set");
let mod: Persister;
let keepSet: Keep;

interface QueryFixture {
  readonly queryKey: readonly unknown[];
  readonly data: unknown;
  readonly dataUpdatedAt: number;
}

function client(queries: readonly QueryFixture[]): PersistedClient {
  return {
    timestamp: Date.now(),
    buster: "offline-cache-v1",
    clientState: {
      mutations: [],
      queries: queries.map(({ queryKey, data, dataUpdatedAt }) => ({
        queryKey: [...queryKey],
        queryHash: JSON.stringify(queryKey),
        state: {
          data,
          dataUpdatedAt,
          dataUpdateCount: 1,
          error: null,
          errorUpdateCount: 0,
          errorUpdatedAt: 0,
          fetchFailureCount: 0,
          fetchFailureReason: null,
          fetchMeta: null,
          isInvalidated: false,
          status: "success",
          fetchStatus: "idle",
        },
      })),
    },
  } as PersistedClient;
}

const detail = (id: string, locale = "en", dataUpdatedAt = Date.now()): QueryFixture => ({
  queryKey: ["recipes", "detail", id, locale],
  data: { id, name: id },
  dataUpdatedAt,
});
const glossary: QueryFixture = {
  queryKey: ["glossary", "en"],
  data: [],
  dataUpdatedAt: Date.now(),
};

function stored(userId: string | null, queries: readonly QueryFixture[]): void {
  store.set(CACHE_KEY, JSON.stringify({ client: client(queries), userId }));
}
const session = (userId: string) =>
  store.set(SESSION_KEY, JSON.stringify({ user: { id: userId } }));
const keys = (restored: PersistedClient | undefined) =>
  restored?.clientState.queries.map((query) => query.queryKey.join("/")) ?? [];
const onDisk = () =>
  JSON.parse(store.get(CACHE_KEY) ?? "null") as {
    client: PersistedClient;
    userId: string | null;
  } | null;
/** Lets queued AsyncStorage operations run. */
const settle = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

let queryClient: QueryClient;

beforeEach(async () => {
  store.clear();
  reports.calls = [];
  appState.listeners = [];
  vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", SUPABASE_URL);
  vi.resetModules();
  keepSet = await import("./keep-set");
  mod = await import("./query-persister");
  queryClient = new QueryClient();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  queryClient.clear();
});

const create = () => mod.createOwnedAsyncStoragePersister({ queryClient });

describe("readStoredUserId (spec 0114 AC-13)", () => {
  it("reads the user from the stored Supabase session", async () => {
    session("user-a");
    await expect(mod.readStoredUserId()).resolves.toBe("user-a");
  });

  it("is null when there is no stored session", async () => {
    await expect(mod.readStoredUserId()).resolves.toBeNull();
  });

  it("is null when storage throws, never waiting on the network", async () => {
    storage.getItem.mockRejectedValueOnce(new Error("io"));
    await expect(mod.readStoredUserId()).resolves.toBeNull();
  });
});

describe("restoreClient", () => {
  it("returns nothing when no entry is stored", async () => {
    await expect(create().persister.restoreClient()).resolves.toBeUndefined();
  });

  it("removes the old bartenderModeQueryCache entry once (AC-14)", async () => {
    store.set(LEGACY_KEY, "{}");

    await create().persister.restoreClient();
    await settle();

    expect(store.has(LEGACY_KEY)).toBe(false);
  });

  it("keeps saved details when the stored session is the stamped owner (AC-1, AC-13)", async () => {
    session("user-a");
    stored("user-a", [detail("negroni"), glossary]);

    const restored = await create().persister.restoreClient();

    expect(keys(restored)).toEqual(["recipes/detail/negroni/en", "glossary/en"]);
  });

  it("drops saved details, but not other entries, when the session names another user (AC-13)", async () => {
    session("user-b");
    stored("user-a", [detail("negroni"), glossary]);

    const restored = await create().persister.restoreClient();

    expect(keys(restored)).toEqual(["glossary/en"]);
  });

  it("scrubs the previous owner's details and favorites entry from disk at once (AC-13)", async () => {
    session("user-b");
    stored("user-a", [detail("negroni"), glossary]);
    store.set(offlineFavoritesKey("user-a"), JSON.stringify({ ids: ["x"], fetchedAt: null }));

    await create().persister.restoreClient();
    await settle();

    expect(keys(onDisk()?.client)).toEqual(["glossary/en"]);
    expect(onDisk()?.userId).toBe("user-b");
    expect(store.has(offlineFavoritesKey("user-a"))).toBe(false);
  });

  it("keeps saved details when no user can be read, and keeps the stamp (AC-13)", async () => {
    stored("user-a", [detail("negroni")]);
    const owned = create();

    const restored = await owned.persister.restoreClient();

    expect(keys(restored)).toEqual(["recipes/detail/negroni/en"]);
    expect(owned.owner()).toBe("user-a");
  });

  it("drops a detail older than 30 days and keeps a newer one (AC-2)", async () => {
    session("user-a");
    stored("user-a", [
      detail("old", "en", Date.now() - 31 * DAY),
      detail("fresh", "en", Date.now() - DAY),
    ]);

    const restored = await create().persister.restoreClient();

    expect(keys(restored)).toEqual(["recipes/detail/fresh/en"]);
  });

  it("starts empty and reports persist-read when the entry is corrupt (AC-14)", async () => {
    store.set(CACHE_KEY, "{broken");

    const restored = await create().persister.restoreClient();

    expect(restored).toBeUndefined();
    expect(reports.calls.map(([kind]) => kind)).toEqual(["persist-read"]);
  });

  it("applies an auth event that arrived during restore before any screen sees the data (AC-13)", async () => {
    session("user-a");
    stored("user-a", [detail("negroni"), glossary]);
    const owned = create();
    owned.handleAuthEvent("SIGNED_IN", "user-b");

    const restored = await owned.persister.restoreClient();

    expect(keys(restored)).toEqual(["glossary/en"]);
    expect(owned.owner()).toBe("user-b");
  });

  it("loads both halves of the keep set for the owner (AC-4)", async () => {
    session("user-a");
    stored("user-a", []);
    store.set("recentlyViewedRecipeIds", JSON.stringify(["r1"]));
    store.set(offlineFavoritesKey("user-a"), JSON.stringify({ ids: ["f1"], fetchedAt: null }));

    await create().persister.restoreClient();

    expect([...(keepSet.currentKeepSet() ?? [])].sort()).toEqual(["f1", "r1"]);
  });

  it("leaves the keep set unloaded when no owner is known, so nothing is pruned (AC-4)", async () => {
    store.set("recentlyViewedRecipeIds", JSON.stringify(["r1"]));

    await create().persister.restoreClient();

    expect(keepSet.currentKeepSet()).toBeNull();
  });
});

describe("persistClient (AC-4, AC-14)", () => {
  it("writes the client stamped with the owner", async () => {
    session("user-a");
    const owned = create();
    await owned.persister.restoreClient();

    await owned.persister.persistClient(client([detail("negroni")]));
    await settle();

    expect(onDisk()?.userId).toBe("user-a");
    expect(keys(onDisk()?.client)).toEqual(["recipes/detail/negroni/en"]);
  });

  it("keeps only the newest locale copy of each recipe", async () => {
    session("user-a");
    const owned = create();
    await owned.persister.restoreClient();

    await owned.persister.persistClient(
      client([detail("negroni", "es", 1000), detail("negroni", "en", 2000)]),
    );
    await settle();

    expect(keys(onDisk()?.client)).toEqual(["recipes/detail/negroni/en"]);
  });

  it("never writes a null stamp while the user is unknown", async () => {
    stored("user-a", []);
    const owned = create();
    await owned.persister.restoreClient();

    await owned.persister.persistClient(client([detail("negroni")]));
    await settle();

    expect(onDisk()?.userId).toBe("user-a");
  });

  it("writes at once, then coalesces changes within a second into one trailing write", async () => {
    vi.useFakeTimers();
    session("user-a");
    const owned = create();
    await owned.persister.restoreClient();
    await settle();
    storage.setItem.mockClear();

    await owned.persister.persistClient(client([detail("a")]));
    await owned.persister.persistClient(client([detail("b")]));
    await owned.persister.persistClient(client([detail("c")]));
    await settle();
    const cacheWrites = () => storage.setItem.mock.calls.filter(([key]) => key === CACHE_KEY);
    expect(cacheWrites()).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1000);
    await settle();

    expect(cacheWrites()).toHaveLength(2);
    expect(keys(onDisk()?.client)).toEqual(["recipes/detail/c/en"]);
  });

  it("flushes a pending write when the app goes to the background", async () => {
    vi.useFakeTimers();
    session("user-a");
    const owned = create();
    await owned.persister.restoreClient();

    await owned.persister.persistClient(client([detail("a")]));
    await owned.persister.persistClient(client([detail("b")]));
    appState.listeners.forEach((listener) => listener("background"));
    await settle();

    expect(keys(onDisk()?.client)).toEqual(["recipes/detail/b/en"]);
  });

  it("reports a failed write once and keeps working (AC-14)", async () => {
    session("user-a");
    const owned = create();
    await owned.persister.restoreClient();
    storage.setItem.mockRejectedValueOnce(new Error("full"));

    await owned.persister.persistClient(client([detail("a")]));
    await settle();

    expect(reports.calls.map(([kind]) => kind)).toEqual(["persist-write"]);
  });
});

describe("handleAuthEvent after restore (spec 0114 AC-13)", () => {
  async function restoredFor(userId: string) {
    session(userId);
    stored(userId, [detail("negroni"), glossary]);
    store.set(offlineFavoritesKey(userId), JSON.stringify({ ids: ["x"], fetchedAt: null }));
    const owned = create();
    await owned.persister.restoreClient();
    owned.markRestored();
    queryClient.setQueryData(["recipes", "detail", "negroni", "en"], { id: "negroni" });
    queryClient.setQueryData(["glossary", "en"], []);
    return owned;
  }

  it("on SIGNED_OUT removes saved details from memory and disk, and the favorites entry", async () => {
    const owned = await restoredFor("user-a");

    owned.handleAuthEvent("SIGNED_OUT", null);
    await settle();

    expect(queryClient.getQueryData(["recipes", "detail", "negroni", "en"])).toBeUndefined();
    expect(queryClient.getQueryData(["glossary", "en"])).toEqual([]);
    expect(keys(onDisk()?.client)).toEqual(["glossary/en"]);
    expect(store.has(offlineFavoritesKey("user-a"))).toBe(false);
    expect(owned.owner()).toBeNull();
  });

  it("on a different user clears the old user's details and adopts the new owner", async () => {
    const owned = await restoredFor("user-a");

    owned.handleAuthEvent("SIGNED_IN", "user-b");
    await settle();

    expect(queryClient.getQueryData(["recipes", "detail", "negroni", "en"])).toBeUndefined();
    expect(onDisk()?.userId).toBe("user-b");
    expect(owned.owner()).toBe("user-b");
  });

  it("cancels a pending throttled write, so the old user's data can't come back", async () => {
    vi.useFakeTimers();
    const owned = await restoredFor("user-a");
    await owned.persister.persistClient(client([detail("first")]));
    await owned.persister.persistClient(client([detail("pending-old-user")]));

    owned.handleAuthEvent("SIGNED_OUT", null);
    await vi.advanceTimersByTimeAsync(2000);
    await settle();

    expect(keys(onDisk()?.client)).not.toContain("recipes/detail/pending-old-user/en");
    expect(keys(onDisk()?.client)).not.toContain("recipes/detail/first/en");
  });

  it("does nothing on a null INITIAL_SESSION", async () => {
    const owned = await restoredFor("user-a");

    owned.handleAuthEvent("INITIAL_SESSION", null);
    await settle();

    expect(queryClient.getQueryData(["recipes", "detail", "negroni", "en"])).toEqual({
      id: "negroni",
    });
    expect(owned.owner()).toBe("user-a");
  });

  it("keeps everything when the same user signs in again (a guest upgrading keeps its ID)", async () => {
    const owned = await restoredFor("user-a");

    owned.handleAuthEvent("USER_UPDATED", "user-a");
    await settle();

    expect(queryClient.getQueryData(["recipes", "detail", "negroni", "en"])).toEqual({
      id: "negroni",
    });
    expect(store.has(offlineFavoritesKey("user-a"))).toBe(true);
  });

  it("adopts the first user seen when there was no owner, without clearing", async () => {
    stored(null, [detail("negroni")]);
    const owned = create();
    await owned.persister.restoreClient();
    owned.markRestored();
    queryClient.setQueryData(["recipes", "detail", "negroni", "en"], { id: "negroni" });

    owned.handleAuthEvent("INITIAL_SESSION", "user-a");
    await settle();

    expect(owned.owner()).toBe("user-a");
    expect(queryClient.getQueryData(["recipes", "detail", "negroni", "en"])).toEqual({
      id: "negroni",
    });
  });

  it("replays events that arrived after restore but before hydration once markRestored runs", async () => {
    session("user-a");
    stored("user-a", []);
    const owned = create();
    await owned.persister.restoreClient();
    queryClient.setQueryData(["recipes", "detail", "negroni", "en"], { id: "negroni" });
    owned.handleAuthEvent("SIGNED_OUT", null);
    expect(owned.owner()).toBe("user-a");

    owned.markRestored();
    await settle();

    expect(owned.owner()).toBeNull();
    expect(queryClient.getQueryData(["recipes", "detail", "negroni", "en"])).toBeUndefined();
  });
});
