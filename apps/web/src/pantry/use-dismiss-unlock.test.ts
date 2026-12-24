// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UnlockDismissal, UnlockIngredient } from "@bartendingapp/shared";

// Spec 0093: the optimistic hide (AC-2, AC-10), the refetch after a write
// (AC-12, AC-13), the key invariant that a mocktails hidden list never gets an
// alcoholic name, and Undo / Show again. The Supabase writes are the mocked
// boundary; the query cache is real.

const dismissUnlockIngredient = vi.fn();
const restoreUnlockIngredient = vi.fn();
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  dismissUnlockIngredient: (...args: unknown[]) => dismissUnlockIngredient(...args),
  restoreUnlockIngredient: (...args: unknown[]) => restoreUnlockIngredient(...args),
}));
vi.mock("@/lib/supabase", () => ({ supabase: { tag: "web-client" } }));
const mocktails = { mocktailsOnly: false, ready: true };
vi.mock("@/mocktails/use-mocktails-query", () => ({ useMocktailsQuery: () => mocktails }));

const { useDismissUnlock, unlockDismissalMutationKey } = await import("./use-dismiss-unlock");
const { useRestoreUnlock } = await import("./use-restore-unlock");
const { isUnlockHiddenKey, unlockDismissalsQueryKey } = await import("./use-unlock-dismissals");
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
const APEROL = row("i-aperol", "Aperol", 2);
const BITTERS = row("i-bitters", "Bitters", 1);

const deferred = () => {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

let queryClient: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: queryClient }, children);

const seed = () => {
  queryClient.setQueryData(unlockIngredientsQueryKey("en", false), [CAMPARI, APEROL, BITTERS]);
  queryClient.setQueryData(unlockIngredientsQueryKey("es", false), [CAMPARI, APEROL]);
  queryClient.setQueryData(unlockIngredientsQueryKey("en", true), [BITTERS]);
  queryClient.setQueryData(unlockDismissalsQueryKey("en", false), [entry("i-old", "Old one")]);
  queryClient.setQueryData(unlockDismissalsQueryKey("es", false), []);
  queryClient.setQueryData(unlockDismissalsQueryKey("en", true), [entry("i-mint", "Mint")]);
};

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
  dismissUnlockIngredient.mockReset();
  restoreUnlockIngredient.mockReset();
  seed();
});

afterEach(() => {
  cleanup();
  queryClient.clear();
});

describe("unlock dismissal query keys", () => {
  it("puts the hidden list under the ranking's prefix, so ranking refreshes reach it (AC-13)", () => {
    const key = unlockDismissalsQueryKey("en", true);

    expect(key.slice(0, unlockIngredientsQueryKeyPrefix.length)).toEqual([
      ...unlockIngredientsQueryKeyPrefix,
    ]);
    expect(key).toEqual(["unlockIngredients", "hidden", "en", { mocktailsOnly: true }]);
  });

  it("tells a hidden list key apart from a ranking key", () => {
    expect(isUnlockHiddenKey(unlockDismissalsQueryKey("ja", false))).toBe(true);
    expect(isUnlockHiddenKey(unlockIngredientsQueryKey("ja", false))).toBe(false);
  });
});

describe("useDismissUnlock", () => {
  it("removes the row from every cached ranking at once, before the write answers (AC-2)", async () => {
    // Arrange
    const write = deferred();
    dismissUnlockIngredient.mockReturnValue(write.promise);
    const { result } = renderHook(() => useDismissUnlock(), { wrapper });

    // Act
    act(() => result.current.mutate({ row: CAMPARI }));

    // Assert
    await waitFor(() =>
      expect(ids(unlockIngredientsQueryKey("en", false))).toEqual(["i-aperol", "i-bitters"]),
    );
    expect(ids(unlockIngredientsQueryKey("es", false))).toEqual(["i-aperol"]);
    expect(ids(unlockIngredientsQueryKey("en", true))).toEqual(["i-bitters"]);
    expect(dismissUnlockIngredient).toHaveBeenCalledWith({ tag: "web-client" }, "i-campari");
    write.resolve();
  });

  it("adds the row to the front of every adult hidden list with its name and count (AC-10)", async () => {
    const write = deferred();
    dismissUnlockIngredient.mockReturnValue(write.promise);
    const { result } = renderHook(() => useDismissUnlock(), { wrapper });

    act(() => result.current.mutate({ row: CAMPARI }));

    await waitFor(() =>
      expect(ids(unlockDismissalsQueryKey("en", false))).toEqual(["i-campari", "i-old"]),
    );
    const [added] = queryClient.getQueryData<readonly UnlockDismissal[]>(
      unlockDismissalsQueryKey("en", false),
    )!;
    expect(added).toMatchObject({ ingredientId: "i-campari", name: "Campari", unlockCount: 3 });
    expect(ids(unlockDismissalsQueryKey("es", false))).toEqual(["i-campari"]);
    write.resolve();
  });

  it("leaves the mocktails hidden list alone when hiding outside mocktails mode (key invariant)", async () => {
    const write = deferred();
    dismissUnlockIngredient.mockReturnValue(write.promise);
    const { result } = renderHook(() => useDismissUnlock(), { wrapper });

    act(() => result.current.mutate({ row: CAMPARI }));

    await waitFor(() => expect(ids(unlockDismissalsQueryKey("en", false))[0]).toBe("i-campari"));
    expect(ids(unlockDismissalsQueryKey("en", true))).toEqual(["i-mint"]);
    write.resolve();
  });

  it("adds the row to the mocktails hidden list when hiding in mocktails mode", async () => {
    mocktails.mocktailsOnly = true;
    const write = deferred();
    dismissUnlockIngredient.mockReturnValue(write.promise);
    const { result } = renderHook(() => useDismissUnlock(), { wrapper });

    act(() => result.current.mutate({ row: BITTERS }));

    await waitFor(() =>
      expect(ids(unlockDismissalsQueryKey("en", true))).toEqual(["i-bitters", "i-mint"]),
    );
    write.resolve();
  });

  it("never lists an ingredient twice when it is already in the hidden list (AC-2)", async () => {
    queryClient.setQueryData(unlockDismissalsQueryKey("en", false), [
      entry("i-campari", "Campari"),
    ]);
    const write = deferred();
    dismissUnlockIngredient.mockReturnValue(write.promise);
    const { result } = renderHook(() => useDismissUnlock(), { wrapper });

    act(() => result.current.mutate({ row: CAMPARI }));

    await waitFor(() =>
      expect(ids(unlockIngredientsQueryKey("en", false))).not.toContain("i-campari"),
    );
    expect(ids(unlockDismissalsQueryKey("en", false))).toEqual(["i-campari"]);
    write.resolve();
  });

  it("does not create a hidden list that was never fetched", async () => {
    queryClient.removeQueries({ queryKey: unlockDismissalsQueryKey("es", false) });
    const write = deferred();
    dismissUnlockIngredient.mockReturnValue(write.promise);
    const { result } = renderHook(() => useDismissUnlock(), { wrapper });

    act(() => result.current.mutate({ row: CAMPARI }));

    await waitFor(() => expect(ids(unlockDismissalsQueryKey("en", false))[0]).toBe("i-campari"));
    expect(queryClient.getQueryData(unlockDismissalsQueryKey("es", false))).toBeUndefined();
    write.resolve();
  });

  it("refetches the ranking and hidden list after a successful hide (AC-13)", async () => {
    dismissUnlockIngredient.mockResolvedValue(undefined);
    const { result } = renderHook(() => useDismissUnlock(), { wrapper });

    await act(() => result.current.mutateAsync({ row: CAMPARI }));

    await waitFor(() => expect(invalidated(unlockIngredientsQueryKey("en", false))).toBe(true));
    expect(invalidated(unlockDismissalsQueryKey("en", false))).toBe(true);
  });

  it("rejects and refetches when the hide fails, so the row can come back (AC-12)", async () => {
    dismissUnlockIngredient.mockRejectedValue(new Error("Failed to fetch"));
    const { result } = renderHook(() => useDismissUnlock(), { wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync({ row: CAMPARI })).rejects.toThrow("Failed to fetch");
    });

    await waitFor(() => expect(invalidated(unlockIngredientsQueryKey("en", false))).toBe(true));
    expect(invalidated(unlockDismissalsQueryKey("en", false))).toBe(true);
  });

  it("waits for the last overlapping write before refetching (AC-13)", async () => {
    // Arrange: a hide and a Show again in flight together.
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

    // Act: the first write lands.
    await act(async () => hide.resolve());
    await waitFor(() =>
      expect(queryClient.isMutating({ mutationKey: unlockDismissalMutationKey })).toBe(1),
    );

    // Assert: no refetch yet, the optimistic removal holds.
    expect(invalidated(unlockIngredientsQueryKey("en", false))).toBe(false);
    expect(ids(unlockIngredientsQueryKey("en", false))).not.toContain("i-campari");

    // Act + assert: the last write lands and the refetch happens.
    await act(async () => restore.resolve());
    await waitFor(() => expect(invalidated(unlockIngredientsQueryKey("en", false))).toBe(true));
  });
});

describe("useRestoreUnlock", () => {
  it("deletes the dismissal and refetches the ranking and hidden list (AC-4, AC-9)", async () => {
    restoreUnlockIngredient.mockResolvedValue(undefined);
    const { result } = renderHook(() => useRestoreUnlock(), { wrapper });

    await act(() => result.current.mutateAsync({ ingredientId: "i-old" }));

    expect(restoreUnlockIngredient).toHaveBeenCalledWith({ tag: "web-client" }, "i-old");
    expect(invalidated(unlockIngredientsQueryKey("en", false))).toBe(true);
    expect(invalidated(unlockDismissalsQueryKey("en", false))).toBe(true);
  });

  it("rejects when the restore fails, so the caller can show its error (AC-12)", async () => {
    restoreUnlockIngredient.mockRejectedValue(new Error("Failed to fetch"));
    const { result } = renderHook(() => useRestoreUnlock(), { wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync({ ingredientId: "i-old" })).rejects.toThrow(
        "Failed to fetch",
      );
    });
    expect(ids(unlockDismissalsQueryKey("en", false))).toEqual(["i-old"]);
  });
});
