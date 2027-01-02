// @vitest-environment jsdom
import type { ReactNode } from "react";
import { onlineManager, QueryClient } from "@tanstack/react-query";
import { offlineFavoritesKey } from "@bartendingapp/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0114 AC-5: the favorites prefetch, one run and the rules that start
// it. Supabase reads, AsyncStorage, expo-image, AppState, and the NetInfo
// reading are the mocked boundaries; the query cache, keep set, onlineManager,
// and the shared prefetch rules are real.

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2027-01-10T12:00:00Z");

const store = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (key: string) => store.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      store.delete(key);
    }),
  },
}));

const net = vi.hoisted(() => ({
  favoriteIds: vi.fn<() => Promise<string[]>>(),
  detail: vi.fn<(id: string, locale: string) => Promise<unknown>>(),
  glossary: vi.fn(),
  prefetchImages: vi.fn<(urls: string[], policy: string) => Promise<boolean>>(),
}));
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  fetchFavoriteRecipeIds: () => net.favoriteIds(),
  fetchRecipeDetail: (_client: unknown, id: string, locale: string) => net.detail(id, locale),
  fetchGlossary: () => net.glossary(),
}));
vi.mock("expo-image", () => ({
  Image: { prefetch: (urls: string[], policy: string) => net.prefetchImages(urls, policy) },
}));
const appState = vi.hoisted(() => ({ listeners: [] as ((state: string) => void)[] }));
vi.mock("react-native", () => ({
  AppState: {
    addEventListener: (_event: string, listener: (state: string) => void) => {
      appState.listeners.push(listener);
      return {
        remove: () => {
          appState.listeners = appState.listeners.filter((other) => other !== listener);
        },
      };
    },
  },
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/i18n", () => ({ useActiveLocale: () => "en" }));
const auth = vi.hoisted(() => ({ session: null as { user: { id: string } } | null }));
vi.mock("@/auth/use-session", () => ({ useSession: () => ({ session: auth.session }) }));
const netInfo = vi.hoisted(() => ({ hasReading: true }));
vi.mock("./netinfo-source", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./netinfo-source")>()),
  hasNetInfoReading: () => netInfo.hasReading,
}));
vi.mock("@react-native-community/netinfo", () => ({ default: { addEventListener: vi.fn() } }));
const reports = vi.hoisted(() => ({ calls: [] as [string, unknown][] }));
vi.mock("./report-offline-error", () => ({
  reportOfflineError: (kind: string, error: unknown) => reports.calls.push([kind, error]),
}));

type Prefetch = typeof import("./use-offline-prefetch");
type Keep = typeof import("./keep-set");
let runFavoritesPrefetch: Prefetch["runFavoritesPrefetch"];
let keepSet: Keep;
let queryClient: QueryClient;

const recipe = (id: string, imageUrl: string | null = `https://img/${id}.webp`) => ({
  id,
  name: id,
  imageUrl,
});
const entry = (userId = "user-a") =>
  JSON.parse(store.get(offlineFavoritesKey(userId)) ?? "null") as {
    ids: string[];
    fetchedAt: string | null;
  } | null;
const saveEntry = (ids: string[], fetchedAt: string | null, userId = "user-a") =>
  store.set(offlineFavoritesKey(userId), JSON.stringify({ ids, fetchedAt }));
function seedDetail(id: string, updatedAt: number, locale = "en") {
  queryClient.setQueryData(["recipes", "detail", id, locale], recipe(id), { updatedAt });
}
const run = (isOwner: () => boolean = () => true) =>
  runFavoritesPrefetch({ queryClient, userId: "user-a", locale: "en", isOwner });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  store.clear();
  reports.calls = [];
  net.favoriteIds.mockReset();
  net.detail.mockReset().mockImplementation(async (id: string) => recipe(id));
  net.glossary.mockReset().mockResolvedValue({ ok: true, value: [] });
  net.prefetchImages.mockReset().mockResolvedValue(true);
  vi.resetModules();
  keepSet = await import("./keep-set");
  ({ runFavoritesPrefetch } = await import("./use-offline-prefetch"));
  queryClient = new QueryClient();
});

afterEach(() => {
  vi.useRealTimers();
  queryClient.clear();
});

describe("runFavoritesPrefetch: when it runs (spec 0114 AC-5)", () => {
  it("does nothing when the last run finished under 24 hours ago", async () => {
    saveEntry(["a"], new Date(NOW - DAY / 2).toISOString());

    await run();

    expect(net.favoriteIds).not.toHaveBeenCalled();
  });

  it("runs when the last run is 24 hours old", async () => {
    saveEntry(["a"], new Date(NOW - DAY).toISOString());
    net.favoriteIds.mockResolvedValue(["a"]);

    await run();

    expect(net.favoriteIds).toHaveBeenCalledTimes(1);
  });

  it("runs on the first time, with no stored entry", async () => {
    net.favoriteIds.mockResolvedValue(["a"]);

    await run();

    expect(net.detail).toHaveBeenCalledWith("a", "en");
  });
});

describe("runFavoritesPrefetch: what it saves (spec 0114 AC-5)", () => {
  it("stores the 50 newest favorite IDs and puts them in the keep set before fetching any detail", async () => {
    const ids = Array.from({ length: 60 }, (_, index) => `r${index}`);
    net.favoriteIds.mockResolvedValue(ids);
    keepSet.setKeepSetRecentIds([]);
    const seenAtFirstFetch: { stored: string[] | undefined; keep: readonly string[] }[] = [];
    net.detail.mockImplementation(async (id: string) => {
      if (seenAtFirstFetch.length === 0) {
        seenAtFirstFetch.push({ stored: entry()?.ids, keep: keepSet.keepSetFavoriteIds() });
      }
      return recipe(id);
    });

    await run();

    expect(seenAtFirstFetch[0]?.stored).toEqual(ids.slice(0, 50));
    expect(seenAtFirstFetch[0]?.keep).toEqual(ids.slice(0, 50));
    expect(net.detail).toHaveBeenCalledTimes(50);
    expect(net.detail).not.toHaveBeenCalledWith("r50", "en");
  });

  it("fetches only favorites with no saved copy or a copy at least 7 days old", async () => {
    net.favoriteIds.mockResolvedValue(["missing", "fresh", "stale"]);
    seedDetail("fresh", NOW - DAY);
    seedDetail("stale", NOW - 7 * DAY);

    await run();

    expect(net.detail.mock.calls.map(([id]) => id).sort()).toEqual(["missing", "stale"]);
  });

  it("treats a copy saved only in another locale as missing in the current one", async () => {
    net.favoriteIds.mockResolvedValue(["a"]);
    seedDetail("a", NOW - DAY, "es");

    await run();

    expect(net.detail).toHaveBeenCalledWith("a", "en");
  });

  it("never has more than 4 detail fetches in flight", async () => {
    net.favoriteIds.mockResolvedValue(Array.from({ length: 10 }, (_, index) => `r${index}`));
    let inFlight = 0;
    let peak = 0;
    net.detail.mockImplementation(async (id: string) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await Promise.resolve();
      inFlight -= 1;
      return recipe(id);
    });

    await run();

    expect(peak).toBe(4);
  });

  it("removes every saved copy of a favorite that now comes back null", async () => {
    net.favoriteIds.mockResolvedValue(["gone"]);
    seedDetail("gone", NOW - 8 * DAY);
    seedDetail("gone", NOW - 8 * DAY, "es");
    net.detail.mockResolvedValue(null);

    await run();

    expect(queryClient.getQueriesData({ queryKey: ["recipes", "detail", "gone"] })).toEqual([]);
  });

  it("prefetches the glossary for the locale and the photos to the disk cache", async () => {
    net.favoriteIds.mockResolvedValue(["a", "b", "nophoto"]);
    net.detail.mockImplementation(async (id: string) =>
      recipe(id, id === "nophoto" ? null : `https://img/${id}.webp`),
    );

    await run();

    expect(net.glossary).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(["glossary", "en"])).toEqual([]);
    expect(net.prefetchImages).toHaveBeenCalledWith(
      ["https://img/a.webp", "https://img/b.webp"],
      "disk",
    );
  });

  it("writes fetchedAt once every detail fetch succeeded", async () => {
    net.favoriteIds.mockResolvedValue(["a"]);

    await run();

    expect(entry()).toEqual({ ids: ["a"], fetchedAt: new Date(NOW).toISOString() });
  });

  it("finishes even when the photos and glossary fail", async () => {
    net.favoriteIds.mockResolvedValue(["a"]);
    net.prefetchImages.mockRejectedValue(new Error("disk"));
    net.glossary.mockResolvedValue({ ok: false, cause: new Error("glossary down") });

    await run();

    expect(entry()?.fetchedAt).toBe(new Date(NOW).toISOString());
    expect(reports.calls).toEqual([]);
  });
});

describe("runFavoritesPrefetch: failures (spec 0114 AC-5, AC-14)", () => {
  it("attempts every detail, writes no fetchedAt, and reports prefetch once when one fails", async () => {
    saveEntry([], null);
    net.favoriteIds.mockResolvedValue(["a", "bad", "c"]);
    const failure = new Error("network");
    net.detail.mockImplementation(async (id: string) => {
      if (id === "bad") throw failure;
      return recipe(id);
    });

    await run();

    expect(net.detail.mock.calls.map(([id]) => id).sort()).toEqual(["a", "bad", "bad", "c"]);
    expect(entry()).toEqual({ ids: ["a", "bad", "c"], fetchedAt: null });
    expect(reports.calls).toEqual([["prefetch", failure]]);
    expect(queryClient.getQueryData(["recipes", "detail", "a", "en"])).toEqual(recipe("a"));
  });

  it("keeps the previous fetchedAt while a new run is going", async () => {
    const previous = new Date(NOW - 2 * DAY).toISOString();
    saveEntry(["old"], previous);
    net.favoriteIds.mockResolvedValue(["a"]);
    let storedDuringFetch: unknown;
    net.detail.mockImplementation(async (id: string) => {
      storedDuringFetch = entry();
      return recipe(id);
    });

    await run();

    expect(storedDuringFetch).toEqual({ ids: ["a"], fetchedAt: previous });
  });

  it("rejects when the favorite IDs can't be read, so the caller reports it", async () => {
    net.favoriteIds.mockRejectedValue(new Error("offline"));

    await expect(run()).rejects.toThrow("offline");
    expect(entry()).toBeNull();
  });
});

describe("runFavoritesPrefetch: zero favorites and ownership (spec 0114 AC-5, AC-13)", () => {
  it("with zero favorites writes an empty list and fetches no details", async () => {
    net.favoriteIds.mockResolvedValue([]);

    await run();

    expect(entry()).toEqual({ ids: [], fetchedAt: new Date(NOW).toISOString() });
    expect(net.detail).not.toHaveBeenCalled();
    expect(keepSet.keepSetFavoriteIds()).toEqual([]);
  });

  it("writes nothing when the user no longer owns the offline cache", async () => {
    net.favoriteIds.mockResolvedValue(["a"]);

    await run(() => false);

    expect(entry()).toBeNull();
    expect(net.detail).not.toHaveBeenCalled();
  });

  it("writes no fetchedAt when ownership changes partway through the run", async () => {
    net.favoriteIds.mockResolvedValue(["a"]);
    let owner = true;
    net.detail.mockImplementation(async (id: string) => {
      owner = false;
      return recipe(id);
    });

    await run(() => owner);

    expect(entry()?.fetchedAt).toBeNull();
  });
});

describe("useOfflinePrefetch: what starts a run (spec 0114 AC-5)", () => {
  interface Root {
    render(node: ReactNode): void;
    unmount(): void;
  }
  type Rendered = { rerender: (restoring: boolean) => void; unmount: () => void };
  let rendered: Rendered[] = [];

  /**
   * Mounts the hook the way `_layout.tsx` does. React and TanStack are loaded
   * after `vi.resetModules()`, the same copies the hook under test got.
   */
  async function mountPrefetch({ restoring = false } = {}): Promise<Rendered> {
    const { act, createElement } = await import("react");
    // @ts-expect-error mobile ships react-dom without @types/react-dom; Root is typed above.
    const { createRoot } = (await import("react-dom/client")) as {
      createRoot: (container: Element) => Root;
    };
    const tanstack = await import("@tanstack/react-query");
    const { useOfflinePrefetch } = await import("./use-offline-prefetch");
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const owner = () => "user-a";
    const Probe = () => {
      useOfflinePrefetch(owner);
      return null;
    };
    const root = createRoot(document.createElement("div"));
    const render = (isRestoring: boolean) =>
      act(() =>
        root.render(
          createElement(
            tanstack.QueryClientProvider,
            { client: queryClient },
            createElement(
              tanstack.IsRestoringProvider,
              { value: isRestoring },
              createElement(Probe),
            ),
          ),
        ),
      );
    render(restoring);
    const handle = { rerender: render, unmount: () => act(() => root.unmount()) };
    rendered.push(handle);
    return handle;
  }
  const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const foreground = (state = "active") =>
    appState.listeners.forEach((listener) => listener(state));

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    appState.listeners = [];
    auth.session = { user: { id: "user-a" } };
    netInfo.hasReading = true;
    const tanstack = await import("@tanstack/react-query");
    tanstack.onlineManager.setOnline(true);
    queryClient = new tanstack.QueryClient();
    net.favoriteIds.mockResolvedValue([]);
  });

  afterEach(async () => {
    rendered.forEach((handle) => handle.unmount());
    rendered = [];
    (await import("@tanstack/react-query")).onlineManager.setOnline(true);
    onlineManager.setOnline(true);
  });

  it("starts a run 3 seconds after the app opens", async () => {
    await mountPrefetch();

    await advance(2999);
    expect(net.favoriteIds).not.toHaveBeenCalled();

    await advance(1);
    expect(net.favoriteIds).toHaveBeenCalledTimes(1);
  });

  it("waits until the saved cache has restored", async () => {
    const screen = await mountPrefetch({ restoring: true });
    await advance(5000);
    expect(net.favoriteIds).not.toHaveBeenCalled();

    screen.rerender(false);
    await advance(3000);

    expect(net.favoriteIds).toHaveBeenCalledTimes(1);
  });

  it("starts nothing before NetInfo has reported once", async () => {
    netInfo.hasReading = false;
    await mountPrefetch();

    await advance(5000);

    expect(net.favoriteIds).not.toHaveBeenCalled();
  });

  it("starts nothing offline", async () => {
    (await import("@tanstack/react-query")).onlineManager.setOnline(false);
    await mountPrefetch();

    await advance(5000);

    expect(net.favoriteIds).not.toHaveBeenCalled();
  });

  it("starts nothing without a session", async () => {
    auth.session = null;
    await mountPrefetch();

    await advance(5000);

    expect(net.favoriteIds).not.toHaveBeenCalled();
  });

  it("starts nothing when the app closes before the 3 seconds pass", async () => {
    const screen = await mountPrefetch();

    await advance(1000);
    screen.unmount();
    rendered = [];
    await advance(5000);

    expect(net.favoriteIds).not.toHaveBeenCalled();
  });

  it("runs again 3 seconds after a return to the foreground", async () => {
    // A failed run writes no fetchedAt, so the next one is still due.
    net.favoriteIds.mockRejectedValue(new TypeError("Network request failed"));
    await mountPrefetch();
    await advance(3000);

    foreground("background");
    await advance(5000);
    expect(net.favoriteIds).toHaveBeenCalledTimes(1);

    foreground();
    await advance(3000);
    expect(net.favoriteIds).toHaveBeenCalledTimes(2);
  });

  it("starts nothing on a second foreground while a run is going", async () => {
    net.favoriteIds.mockReturnValue(new Promise<string[]>(() => {}));
    await mountPrefetch();
    await advance(3000);

    foreground();
    await advance(3000);

    expect(net.favoriteIds).toHaveBeenCalledTimes(1);
  });

  it("reports a failed run once as a prefetch failure (AC-14)", async () => {
    const failure = new TypeError("Network request failed");
    net.favoriteIds.mockRejectedValue(failure);
    await mountPrefetch();

    await advance(3000);

    expect(reports.calls).toEqual([["prefetch", failure]]);
  });

  it("starts no second run once a run has finished today", async () => {
    await mountPrefetch();
    await advance(3000);

    foreground();
    await advance(3000);

    expect(net.favoriteIds).toHaveBeenCalledTimes(1);
  });
});
