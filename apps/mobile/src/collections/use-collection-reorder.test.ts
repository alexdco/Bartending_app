// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
// @ts-expect-error mobile ships react-dom without @types/react-dom; Root is typed below.
import { createRoot as untypedCreateRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecipeSearchResult } from "@bartendingapp/shared";

// Spec 0112: the mobile Reorder hooks, mirroring the web ones.
// A small renderHook on the mobile app's own react-dom (Testing Library's
// react-dom is a different React copy here), as in use-creator-page.test.ts. The shared Supabase calls are the mocked
// boundary; the query cache and TanStack's mutation scope are real, so these
// tests see the same ordering and invalidation the page does.

const shared = vi.hoisted(() => ({
  moveCollectionRecipe: vi.fn(),
  fetchCollectionRecipes: vi.fn(),
}));
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  moveCollectionRecipe: (...args: unknown[]) => shared.moveCollectionRecipe(...args),
  fetchCollectionRecipes: (...args: unknown[]) => shared.fetchCollectionRecipes(...args),
}));
vi.mock("@/lib/supabase", () => ({ supabase: { tag: "mobile-client" } }));
vi.mock("@/auth/use-session", () => ({ useSession: () => ({ session: { user: { id: "u" } } }) }));
vi.mock("@/mocktails/mocktails-context", () => ({
  useMocktailsQuery: () => ({ mocktailsOnly: false, ready: true }),
}));
vi.mock("@/i18n", () => ({ useActiveLocale: () => "en" }));
vi.mock("@/analytics/posthog-client", () => ({ track: vi.fn() }));

const { collectionOrderQueryKey, useCollectionOrder, useCollectionReorder } =
  await import("./use-collection-reorder");

interface Root {
  render(node: ReactNode): void;
  unmount(): void;
}
const createRoot = untypedCreateRoot as (container: Element) => Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];
function renderHook<T>(
  hook: () => T,
  { wrapper }: { wrapper: (props: { children: ReactNode }) => ReactNode },
) {
  const result = { current: undefined as T };
  const Probe = () => {
    result.current = hook();
    return null;
  };
  const root = createRoot(document.createElement("div"));
  roots.push(root);
  act(() => root.render(createElement(wrapper, null, createElement(Probe))));
  return { result };
}
const cleanup = () => roots.splice(0).forEach((root) => act(() => root.unmount()));
async function waitFor(assertion: () => void, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  for (;;) {
    try {
      assertion();
      return;
    } catch (error) {
      if (Date.now() - start > timeoutMs) throw error;
      await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    }
  }
}

const ID = "c1";
const drink = (id: string): RecipeSearchResult =>
  ({ id, name: `Drink ${id}`, imageUrl: null }) as unknown as RecipeSearchResult;
const A = drink("a");
const B = drink("b");
const C = drink("c");
const D = drink("d");
const ORDER_KEY = collectionOrderQueryKey(ID, "en", false);
const RECIPES_KEY = ["collection", ID, "recipes", "en", { mocktailsOnly: false }];
const COLLECTION_KEY = ["collection", ID];
const SAVED_KEY = ["collections", "list", { mocktailsOnly: false }];

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
}
const deferred = <T>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

const setup = (order: readonly RecipeSearchResult[] = [A, B, C, D]) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient.setQueryData(ORDER_KEY, [...order]);
  queryClient.setQueryData(RECIPES_KEY, { pages: [[...order]], pageParams: [0] });
  queryClient.setQueryData(COLLECTION_KEY, { id: ID, name: "Tiki night" });
  queryClient.setQueryData(SAVED_KEY, [{ id: ID }]);
  const isStale = (key: readonly unknown[]) =>
    queryClient.getQueryState(key)?.isInvalidated ?? false;
  const ids = () =>
    (queryClient.getQueryData<RecipeSearchResult[]>(ORDER_KEY) ?? []).map((r) => r.id);
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  return { ...renderHook(() => useCollectionReorder(ID), { wrapper }), queryClient, isStale, ids };
};

beforeEach(() => {
  shared.moveCollectionRecipe.mockReset().mockResolvedValue({ ok: true, value: undefined });
  shared.fetchCollectionRecipes.mockReset().mockResolvedValue([A, B]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useCollectionReorder: move", () => {
  // covers: AC-4
  it("puts the new order on screen at once, before the save resolves", () => {
    shared.moveCollectionRecipe.mockReturnValue(new Promise(() => undefined));
    const { result, ids } = setup();

    let next: readonly RecipeSearchResult[] | null = null;
    act(() => {
      next = result.current.move("d", 0, "drag");
    });

    expect(ids()).toEqual(["d", "a", "b", "c"]);
    expect(next).not.toBeNull();
  });

  // covers: AC-4, AC-10 (the write is "move one drink before another")
  it("saves the move as the drink plus the neighbor it now sits before", async () => {
    const { result } = setup();

    act(() => {
      result.current.move("d", 1, "drag");
    });

    await waitFor(() =>
      expect(shared.moveCollectionRecipe).toHaveBeenCalledWith(
        { tag: "mobile-client" },
        ID,
        "d",
        "b",
      ),
    );
  });

  // covers: AC-4
  it("sends a null neighbor when the drink moves to the end", async () => {
    const { result } = setup();

    act(() => {
      result.current.move("a", 3, "buttons");
    });

    await waitFor(() =>
      expect(shared.moveCollectionRecipe).toHaveBeenCalledWith(
        { tag: "mobile-client" },
        ID,
        "a",
        null,
      ),
    );
  });

  // covers: AC-4
  it("returns null and sends nothing when the drink is dropped where it started", () => {
    const { result, ids } = setup();

    let next: readonly RecipeSearchResult[] | null = [];
    act(() => {
      next = result.current.move("b", 1, "drag");
    });

    expect(next).toBeNull();
    expect(ids()).toEqual(["a", "b", "c", "d"]);
    expect(shared.moveCollectionRecipe).not.toHaveBeenCalled();
  });

  it("returns null for a drink that is not in the list", () => {
    const { result } = setup();

    let next: readonly RecipeSearchResult[] | null = [];
    act(() => {
      next = result.current.move("zzz", 0, "drag");
    });

    expect(next).toBeNull();
    expect(shared.moveCollectionRecipe).not.toHaveBeenCalled();
  });
});

describe("useCollectionReorder: ordering and saving state", () => {
  // covers: AC-6 (moves made quickly save in the order they were made)
  it("saves quick moves one at a time, in the order they were made", async () => {
    const first = deferred<{ ok: true; value: undefined }>();
    shared.moveCollectionRecipe
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue({ ok: true, value: undefined });
    const { result, ids } = setup();

    act(() => {
      result.current.move("d", 0, "buttons");
    });
    act(() => {
      result.current.move("c", 0, "buttons");
    });

    expect(ids()).toEqual(["c", "d", "a", "b"]);
    await waitFor(() => expect(shared.moveCollectionRecipe).toHaveBeenCalledTimes(1));
    expect(shared.moveCollectionRecipe.mock.calls[0]?.[2]).toBe("d");

    await act(async () => first.resolve({ ok: true, value: undefined }));

    await waitFor(() => expect(shared.moveCollectionRecipe).toHaveBeenCalledTimes(2));
    expect(shared.moveCollectionRecipe.mock.calls[1]?.slice(2)).toEqual(["c", "d"]);
  });

  // covers: AC-3 (Done is disabled while a move is still saving)
  it("reports isSaving while a move is pending and clears it when it settles", async () => {
    const pending = deferred<{ ok: true; value: undefined }>();
    shared.moveCollectionRecipe.mockReturnValue(pending.promise);
    const { result } = setup();

    act(() => {
      result.current.move("d", 0, "drag");
    });
    await waitFor(() => expect(result.current.isSaving).toBe(true));

    await act(async () => pending.resolve({ ok: true, value: undefined }));

    await waitFor(() => expect(result.current.isSaving).toBe(false));
  });
});

describe("useCollectionReorder: after the last move settles", () => {
  // covers: AC-3, AC-7 (Back still shows the saved move on Saved and the card view)
  it("marks the card view, Saved, and the collection stale, but not the reorder list", async () => {
    const { result, isStale } = setup();

    act(() => {
      result.current.move("d", 0, "drag");
    });

    await waitFor(() => expect(isStale(RECIPES_KEY)).toBe(true));
    expect(isStale(SAVED_KEY)).toBe(true);
    expect(isStale(COLLECTION_KEY)).toBe(true);
    expect(isStale(ORDER_KEY)).toBe(false);
  });

  // covers: AC-6
  it("shows the failed drink and reloads the list when the server says not_found", async () => {
    shared.moveCollectionRecipe.mockResolvedValue({ ok: false, error: "not_found" });
    const { result, isStale } = setup();

    act(() => {
      result.current.move("d", 0, "drag");
    });

    await waitFor(() => expect(result.current.failedDrink).toBe("Drink d"));
    expect(isStale(ORDER_KEY)).toBe(true);
  });

  // covers: AC-6 (once the moves still saving finish, the list reloads)
  it("waits for every pending move before reloading after a failure", async () => {
    const second = deferred<{ ok: true; value: undefined }>();
    shared.moveCollectionRecipe
      .mockResolvedValueOnce({ ok: false, error: "unknown", cause: new Error("boom") })
      .mockReturnValueOnce(second.promise);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { result, isStale } = setup();

    act(() => {
      result.current.move("d", 0, "drag");
    });
    act(() => {
      result.current.move("c", 0, "drag");
    });

    await waitFor(() => expect(result.current.failedDrink).toBe("Drink d"));
    await waitFor(() => expect(shared.moveCollectionRecipe).toHaveBeenCalledTimes(2));
    expect(isStale(ORDER_KEY)).toBe(false);

    await act(async () => second.resolve({ ok: true, value: undefined }));

    await waitFor(() => expect(isStale(ORDER_KEY)).toBe(true));
  });

  // covers: AC-6
  it("treats a thrown network error like a failed move", async () => {
    shared.moveCollectionRecipe.mockRejectedValue(new TypeError("Failed to fetch"));
    const { result, isStale } = setup();

    act(() => {
      result.current.move("a", 2, "buttons");
    });

    await waitFor(() => expect(result.current.failedDrink).toBe("Drink a"));
    expect(isStale(ORDER_KEY)).toBe(true);
  });

  // covers: AC-3, AC-6 (networkMode "always": an offline move fails at once
  // instead of pausing, so Done never stays disabled until reconnect)
  it("runs the save even when TanStack thinks the device is offline", async () => {
    const { onlineManager } = await import("@tanstack/react-query");
    onlineManager.setOnline(false);
    try {
      shared.moveCollectionRecipe.mockRejectedValue(new TypeError("Network request failed"));
      const { result } = setup();

      act(() => {
        result.current.move("d", 0, "drag");
      });

      await waitFor(() => expect(result.current.failedDrink).toBe("Drink d"));
      expect(shared.moveCollectionRecipe).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(result.current.isSaving).toBe(false));
    } finally {
      onlineManager.setOnline(true);
    }
  });

  // covers: AC-6 (a move made while the failure reload is running must not cancel it for good)
  it("still reloads the list when a move lands during the failure reload", async () => {
    const reload = deferred<RecipeSearchResult[]>();
    shared.fetchCollectionRecipes
      .mockResolvedValueOnce([A, B, C, D])
      .mockReturnValueOnce(reload.promise)
      .mockResolvedValue([C, A, B, D]);
    shared.moveCollectionRecipe
      .mockResolvedValueOnce({ ok: false, error: "not_found" })
      .mockResolvedValue({ ok: true, value: undefined });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    const { result } = renderHook(
      () => ({ order: useCollectionOrder(ID), reorder: useCollectionReorder(ID) }),
      { wrapper },
    );
    const ids = () => (result.current.order.data ?? []).map((r) => r.id);
    await waitFor(() => expect(ids()).toEqual(["a", "b", "c", "d"]));

    act(() => {
      result.current.reorder.move("d", 0, "drag");
    });
    await waitFor(() => expect(shared.fetchCollectionRecipes).toHaveBeenCalledTimes(2));

    act(() => {
      result.current.reorder.move("c", 0, "drag");
    });

    await waitFor(() => expect(result.current.reorder.isSaving).toBe(false));
    await waitFor(() => expect(ids()).toEqual(["c", "a", "b", "d"]));
  });

  // covers: AC-6 (the message shows even when a later move in the same burst saves)
  it("keeps the failure message when a later move in the same burst saves", async () => {
    const first = deferred<{ ok: false; error: "not_found" }>();
    shared.moveCollectionRecipe
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue({ ok: true, value: undefined });
    const { result } = setup();

    act(() => {
      result.current.move("d", 0, "drag");
    });
    act(() => {
      result.current.move("c", 0, "drag");
    });
    await act(async () => first.resolve({ ok: false, error: "not_found" }));

    await waitFor(() => expect(result.current.isSaving).toBe(false));
    expect(result.current.failedDrink).toBe("Drink d");
  });

  it("clears the failure message after a later move saves", async () => {
    shared.moveCollectionRecipe
      .mockResolvedValueOnce({ ok: false, error: "not_found" })
      .mockResolvedValue({ ok: true, value: undefined });
    const { result } = setup();

    act(() => {
      result.current.move("d", 0, "drag");
    });
    await waitFor(() => expect(result.current.failedDrink).toBe("Drink d"));

    act(() => {
      result.current.move("a", 3, "drag");
    });

    await waitFor(() => expect(result.current.failedDrink).toBeNull());
  });
});

describe("useCollectionReorder: saved move counts for analytics", () => {
  // covers: AC-11 (move_count counts saved moves; method comes from the mix)
  it("counts saved moves by method and leaves failed moves out", async () => {
    shared.moveCollectionRecipe
      .mockResolvedValueOnce({ ok: true, value: undefined })
      .mockResolvedValueOnce({ ok: false, error: "not_found" })
      .mockResolvedValueOnce({ ok: true, value: undefined });
    const { result } = setup();

    act(() => {
      result.current.move("d", 0, "drag");
    });
    act(() => {
      result.current.move("c", 0, "drag");
    });
    act(() => {
      result.current.move("b", 0, "buttons");
    });

    await waitFor(() => expect(result.current.isSaving).toBe(false));
    await waitFor(() => expect(result.current.savedMoves).toEqual({ drag: 1, buttons: 1 }));
  });
});

describe("useCollectionReorder: writeOrderToCardView", () => {
  // covers: AC-3 (Done shows the card view in the new order)
  it("puts the reordered list into the card view's first page", () => {
    const { result, queryClient } = setup();
    shared.moveCollectionRecipe.mockReturnValue(new Promise(() => undefined));

    act(() => {
      result.current.move("d", 0, "drag");
    });
    act(() => {
      result.current.writeOrderToCardView();
    });

    expect(queryClient.getQueryData(RECIPES_KEY)).toEqual({
      pages: [[D, A, B, C]],
      pageParams: [0],
    });
  });
});

describe("useCollectionOrder", () => {
  // covers: AC-3 (every visible drink loads, up to 200)
  it("loads the whole visible list in one call of up to 200 drinks", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);

    const { result } = renderHook(() => useCollectionOrder(ID), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual([A, B]));
    expect(shared.fetchCollectionRecipes).toHaveBeenCalledWith({ tag: "mobile-client" }, ID, {
      pageLimit: 200,
      pageOffset: 0,
      locale: "en",
      mocktailsOnly: false,
    });
  });

  // covers: AC-3 (Back and straight back in while moves still save)
  it("waits for moves still saving before it loads the order", async () => {
    const pending = deferred<{ ok: true; value: undefined }>();
    shared.moveCollectionRecipe.mockReturnValue(pending.promise);
    const { result, queryClient } = setup();
    act(() => {
      result.current.move("d", 0, "drag");
    });
    await waitFor(() => expect(result.current.isSaving).toBe(true));

    // Back unmounts the list, and gcTime 0 drops its cached order.
    queryClient.removeQueries({ queryKey: ORDER_KEY });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    renderHook(() => useCollectionOrder(ID), { wrapper });
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
    expect(shared.fetchCollectionRecipes).not.toHaveBeenCalled();

    await act(async () => pending.resolve({ ok: true, value: undefined }));

    await waitFor(() => expect(shared.fetchCollectionRecipes).toHaveBeenCalledTimes(1));
  });
});
