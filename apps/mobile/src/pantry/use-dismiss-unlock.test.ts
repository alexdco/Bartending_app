// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
// @ts-expect-error mobile ships react-dom without @types/react-dom; Root is typed below.
import { createRoot as untypedCreateRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UnlockDismissal, UnlockIngredient } from "@bartendingapp/shared";

// Mobile resolves its own React (and react-dom) copy, which differs from the
// root copy @testing-library/react renders with, so hooks render here through
// mobile's react-dom directly.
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

// Spec 0093 on mobile: the optimistic hide (AC-2, AC-10), the refetch after a
// write (AC-12, AC-13), the mocktails key invariant, Undo / Show again, and
// the hidden list loading with the screen under the ranking's rule (AC-7).
// The Supabase calls, the session, the locale, and the mocktails flag are the
// mocked boundaries; the query cache is real.

const dismissUnlockIngredient = vi.fn();
const restoreUnlockIngredient = vi.fn();
const fetchUnlockDismissals = vi.fn();
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  dismissUnlockIngredient: (...args: unknown[]) => dismissUnlockIngredient(...args),
  restoreUnlockIngredient: (...args: unknown[]) => restoreUnlockIngredient(...args),
  fetchUnlockDismissals: (...args: unknown[]) => fetchUnlockDismissals(...args),
}));
vi.mock("@/lib/supabase", () => ({ supabase: { tag: "mobile-client" } }));
const sessionState: { session: object | null } = { session: { user: { id: "u-1" } } };
vi.mock("@/auth/use-session", () => ({ useSession: () => sessionState }));
const localeState = { locale: "en" };
vi.mock("@/i18n", () => ({ useActiveLocale: () => localeState.locale }));
const mocktails = { mocktailsOnly: false, ready: true };
vi.mock("@/mocktails/mocktails-context", () => ({ useMocktailsQuery: () => mocktails }));

const { useDismissUnlock, unlockDismissalMutationKey } = await import("./use-dismiss-unlock");
const { useRestoreUnlock } = await import("./use-restore-unlock");
const { isUnlockHiddenKey, unlockDismissalsQueryKey, useUnlockDismissals } =
  await import("./use-unlock-dismissals");
const { unlockIngredientsQueryKey, unlockIngredientsQueryKeyPrefix } =
  await import("./use-unlock-ingredients");

const row = (ingredientId: string, name: string, unlockCount = 2): UnlockIngredient => ({
  ingredientId,
  name,
  unlockCount,
  onShoppingList: false,
  previewRecipes: [],
});
const entry = (
  ingredientId: string,
  name: string,
  unlockCount: number | null = 1,
): UnlockDismissal => ({
  ingredientId,
  name,
  unlockCount,
  dismissedAt: "2026-12-01T00:00:00.000Z",
});

const CAMPARI = row("i-campari", "Campari", 3);
const BITTERS = row("i-bitters", "Bitters", 1);

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

let queryClient: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: queryClient }, children);

const ids = (key: readonly unknown[]) =>
  (queryClient.getQueryData<readonly { ingredientId: string }[]>(key) ?? []).map(
    (item) => item.ingredientId,
  );
const invalidated = (key: readonly unknown[]) =>
  queryClient.getQueryState(key)?.isInvalidated ?? false;

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  mocktails.mocktailsOnly = false;
  mocktails.ready = true;
  sessionState.session = { user: { id: "u-1" } };
  localeState.locale = "en";
  vi.clearAllMocks();
  queryClient.setQueryData(unlockIngredientsQueryKey("en", false), [CAMPARI, BITTERS]);
  queryClient.setQueryData(unlockIngredientsQueryKey("en", true), [BITTERS]);
  queryClient.setQueryData(unlockDismissalsQueryKey("en", false), [entry("i-old", "Old one")]);
  queryClient.setQueryData(unlockDismissalsQueryKey("en", true), [entry("i-mint", "Mint")]);
});

afterEach(() => {
  cleanup();
  queryClient.clear();
});

describe("mobile unlock dismissal query keys", () => {
  it("puts the hidden list under the ranking's prefix (AC-13)", () => {
    expect(unlockDismissalsQueryKey("ru", false)).toEqual([
      ...unlockIngredientsQueryKeyPrefix,
      "hidden",
      "ru",
      { mocktailsOnly: false },
    ]);
  });

  it("tells a hidden list key apart from a ranking key", () => {
    expect(isUnlockHiddenKey(unlockDismissalsQueryKey("en", true))).toBe(true);
    expect(isUnlockHiddenKey(unlockIngredientsQueryKey("en", true))).toBe(false);
  });
});

describe("useDismissUnlock (mobile)", () => {
  it("moves the row from the ranking to the front of the hidden list before the write answers (AC-2, AC-10)", async () => {
    const write = deferred();
    dismissUnlockIngredient.mockReturnValue(write.promise);
    const { result } = renderHook(() => useDismissUnlock(), { wrapper });

    act(() => result.current.mutate({ row: CAMPARI }));

    await waitFor(() => expect(ids(unlockIngredientsQueryKey("en", false))).toEqual(["i-bitters"]));
    expect(ids(unlockDismissalsQueryKey("en", false))).toEqual(["i-campari", "i-old"]);
    expect(dismissUnlockIngredient).toHaveBeenCalledWith({ tag: "mobile-client" }, "i-campari");
    write.resolve();
  });

  it("keeps an adult hide out of the mocktails hidden list (key invariant)", async () => {
    const write = deferred();
    dismissUnlockIngredient.mockReturnValue(write.promise);
    const { result } = renderHook(() => useDismissUnlock(), { wrapper });

    act(() => result.current.mutate({ row: CAMPARI }));

    await waitFor(() => expect(ids(unlockDismissalsQueryKey("en", false))[0]).toBe("i-campari"));
    expect(ids(unlockDismissalsQueryKey("en", true))).toEqual(["i-mint"]);
    write.resolve();
  });

  it("adds a mocktails mode hide to the mocktails hidden list too", async () => {
    mocktails.mocktailsOnly = true;
    const write = deferred();
    dismissUnlockIngredient.mockReturnValue(write.promise);
    const { result } = renderHook(() => useDismissUnlock(), { wrapper });

    act(() => result.current.mutate({ row: BITTERS }));

    await waitFor(() =>
      expect(ids(unlockDismissalsQueryKey("en", true))).toEqual(["i-bitters", "i-mint"]),
    );
    expect(ids(unlockIngredientsQueryKey("en", true))).toEqual([]);
    write.resolve();
  });

  it("rejects and refetches when the hide fails, so the row can come back (AC-12)", async () => {
    dismissUnlockIngredient.mockRejectedValue(new Error("Network request failed"));
    const { result } = renderHook(() => useDismissUnlock(), { wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync({ row: CAMPARI })).rejects.toThrow(
        "Network request failed",
      );
    });

    await waitFor(() => expect(invalidated(unlockIngredientsQueryKey("en", false))).toBe(true));
    expect(invalidated(unlockDismissalsQueryKey("en", false))).toBe(true);
  });

  it("waits for the last overlapping write before refetching (AC-13)", async () => {
    const hide = deferred();
    const restore = deferred();
    dismissUnlockIngredient.mockReturnValue(hide.promise);
    restoreUnlockIngredient.mockReturnValue(restore.promise);
    const { result } = renderHook(
      () => ({ dismiss: useDismissUnlock(), restore: useRestoreUnlock() }),
      {
        wrapper,
      },
    );
    act(() => result.current.dismiss.mutate({ row: CAMPARI }));
    act(() => result.current.restore.mutate({ ingredientId: "i-old" }));
    await waitFor(() =>
      expect(queryClient.isMutating({ mutationKey: unlockDismissalMutationKey })).toBe(2),
    );

    await act(async () => hide.resolve());
    await waitFor(() =>
      expect(queryClient.isMutating({ mutationKey: unlockDismissalMutationKey })).toBe(1),
    );
    expect(invalidated(unlockIngredientsQueryKey("en", false))).toBe(false);

    await act(async () => restore.resolve());
    await waitFor(() => expect(invalidated(unlockIngredientsQueryKey("en", false))).toBe(true));
  });
});

describe("useRestoreUnlock (mobile)", () => {
  it("deletes the dismissal and refetches the ranking and hidden list (AC-4, AC-9)", async () => {
    restoreUnlockIngredient.mockResolvedValue(undefined);
    const { result } = renderHook(() => useRestoreUnlock(), { wrapper });

    await act(() => result.current.mutateAsync({ ingredientId: "i-old" }));

    expect(restoreUnlockIngredient).toHaveBeenCalledWith({ tag: "mobile-client" }, "i-old");
    expect(invalidated(unlockDismissalsQueryKey("en", false))).toBe(true);
  });
});

describe("useUnlockDismissals (mobile)", () => {
  it("loads with the screen, using the app's locale and mocktails flag (AC-7, value sourcing)", async () => {
    localeState.locale = "es";
    mocktails.mocktailsOnly = true;
    fetchUnlockDismissals.mockResolvedValue([entry("i-mint", "Menta")]);

    const { result } = renderHook(() => useUnlockDismissals({ enabled: true }), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchUnlockDismissals).toHaveBeenCalledWith(
      { tag: "mobile-client" },
      { locale: "es", mocktailsOnly: true },
    );
    expect(result.current.data?.map((item) => item.name)).toEqual(["Menta"]);
  });

  it("waits for the guest session instead of fetching without one", () => {
    sessionState.session = null;

    const { result } = renderHook(() => useUnlockDismissals({ enabled: true }), { wrapper });

    expect(result.current.fetchStatus).toBe("idle");
    expect(fetchUnlockDismissals).not.toHaveBeenCalled();
  });

  it("waits until the mocktails flag is known (AC-8)", () => {
    mocktails.ready = false;

    renderHook(() => useUnlockDismissals({ enabled: true }), { wrapper });

    expect(fetchUnlockDismissals).not.toHaveBeenCalled();
  });

  it("does not fetch when the pantry is empty (AC-10)", () => {
    renderHook(() => useUnlockDismissals({ enabled: false }), { wrapper });

    expect(fetchUnlockDismissals).not.toHaveBeenCalled();
  });
});
