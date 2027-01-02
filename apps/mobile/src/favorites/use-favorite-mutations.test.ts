// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
// @ts-expect-error mobile ships react-dom without @types/react-dom; Root is typed below.
import { createRoot as untypedCreateRoot } from "react-dom/client";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isOfflineError } from "@bartendingapp/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0114 AC-9: offline, the favorite mutations refuse to run, the
// optimistic heart rolls back, and nothing queues for later. Supabase and
// PostHog are the mocked boundaries; the query cache is real.

const net = vi.hoisted(() => ({ add: vi.fn(), remove: vi.fn() }));
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  addFavorite: (_client: unknown, id: string) => net.add(id),
  removeFavorite: (_client: unknown, id: string) => net.remove(id),
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/i18n", () => ({ useActiveLocale: () => "en" }));
vi.mock("@/mocktails/mocktails-context", () => ({
  useMocktailsQuery: () => ({ mocktailsOnly: false, ready: true }),
}));
const track = vi.hoisted(() => vi.fn());
vi.mock("@/analytics/posthog-client", () => ({ track }));

const { useAddFavorite, useRemoveFavorite } = await import("./use-favorite-mutations");
const { favoriteRecipeIdsQueryKey } = await import("./use-favorites");

interface Root {
  render(node: ReactNode): void;
  unmount(): void;
}
const createRoot = untypedCreateRoot as (container: Element) => Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];

let queryClient: QueryClient;
function renderHook<T>(hook: () => T) {
  const result = { current: undefined as unknown as T };
  const Probe = () => {
    result.current = hook();
    return null;
  };
  const root = createRoot(document.createElement("div"));
  roots.push(root);
  act(() =>
    root.render(createElement(QueryClientProvider, { client: queryClient }, createElement(Probe))),
  );
  return result;
}

beforeEach(() => {
  onlineManager.setOnline(true);
  net.add.mockReset().mockResolvedValue(undefined);
  net.remove.mockReset().mockResolvedValue(undefined);
  track.mockClear();
  // The app's defaults (spec 0114 AC-6): nothing pauses, so the guard decides.
  queryClient = new QueryClient({
    defaultOptions: { mutations: { networkMode: "always" }, queries: { networkMode: "always" } },
  });
  queryClient.setQueryData(favoriteRecipeIdsQueryKey, ["negroni"]);
});

afterEach(() => {
  roots.splice(0).forEach((root) => act(() => root.unmount()));
  queryClient.clear();
  onlineManager.setOnline(true);
});

describe("useAddFavorite offline (spec 0114 AC-9)", () => {
  it("rejects with the offline error, never calls Supabase, and rolls the heart back", async () => {
    onlineManager.setOnline(false);
    const mutation = renderHook(() => useAddFavorite());

    let error: unknown;
    await act(async () => {
      error = await mutation.current
        .mutateAsync({ recipeId: "mojito" })
        .catch((caught: unknown) => caught);
    });

    expect(isOfflineError(error)).toBe(true);
    expect(net.add).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(favoriteRecipeIdsQueryKey)).toEqual(["negroni"]);
    expect(track).not.toHaveBeenCalled();
  });

  it("runs nothing later when the network comes back", async () => {
    onlineManager.setOnline(false);
    const mutation = renderHook(() => useAddFavorite());
    await act(async () => {
      await mutation.current.mutateAsync({ recipeId: "mojito" }).catch(() => undefined);
    });

    await act(async () => {
      onlineManager.setOnline(true);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(net.add).not.toHaveBeenCalled();
  });

  it("still favorites online", async () => {
    const mutation = renderHook(() => useAddFavorite());

    await act(async () => {
      await mutation.current.mutateAsync({ recipeId: "mojito" });
    });

    expect(net.add).toHaveBeenCalledWith("mojito");
    expect(track).toHaveBeenCalledWith("recipe_favorited", {
      recipe_id: "mojito",
      is_favorited: true,
    });
  });
});

describe("useRemoveFavorite offline (spec 0114 AC-9)", () => {
  it("rejects with the offline error and keeps the recipe favorited", async () => {
    onlineManager.setOnline(false);
    const mutation = renderHook(() => useRemoveFavorite());

    let error: unknown;
    await act(async () => {
      error = await mutation.current
        .mutateAsync({ recipeId: "negroni" })
        .catch((caught: unknown) => caught);
    });

    expect(isOfflineError(error)).toBe(true);
    expect(net.remove).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(favoriteRecipeIdsQueryKey)).toEqual(["negroni"]);
  });
});
