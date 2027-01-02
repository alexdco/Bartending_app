// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
// @ts-expect-error mobile ships react-dom without @types/react-dom; Root is typed below.
import { createRoot as untypedCreateRoot } from "react-dom/client";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isOfflineError } from "@bartendingapp/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0114 AC-9: offline, Save to collection and creating a collection are
// refused, the optimistic tick rolls back, and nothing runs later. Supabase
// and PostHog are the mocked boundaries; the query cache is real.

const net = vi.hoisted(() => ({ add: vi.fn(), remove: vi.fn(), create: vi.fn() }));
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  addRecipeToCollection: (_client: unknown, collectionId: string, recipeId: string) =>
    net.add(collectionId, recipeId),
  removeRecipeFromCollection: (_client: unknown, collectionId: string, recipeId: string) =>
    net.remove(collectionId, recipeId),
  createCollection: (_client: unknown, name: string) => net.create(name),
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/i18n", () => ({ useActiveLocale: () => "en" }));
vi.mock("@/mocktails/mocktails-context", () => ({
  useMocktailsQuery: () => ({ mocktailsOnly: false, ready: true }),
  useMocktailsOnly: () => false,
}));
vi.mock("@/auth/use-session", () => ({ useSession: () => ({ session: {} }) }));
const track = vi.hoisted(() => vi.fn());
vi.mock("@/analytics/posthog-client", () => ({ track }));

const { useCreateCollection, useToggleCollectionRecipe } = await import("./use-collections");
/** The recipe's ticked collections (the cache the Save to collection sheet reads). */
const tickedKey = ["collections", "recipe", "negroni"] as const;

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
/** Runs a mutation to the end and returns what it rejected with, if anything. */
async function settle(run: () => Promise<unknown>): Promise<unknown> {
  let error: unknown;
  await act(async () => {
    error = await run().then(
      () => undefined,
      (caught: unknown) => caught,
    );
  });
  return error;
}

beforeEach(() => {
  onlineManager.setOnline(true);
  track.mockClear();
  // The app's defaults (spec 0114 AC-6): nothing pauses, so the guard decides.
  queryClient = new QueryClient({
    defaultOptions: { mutations: { networkMode: "always" }, queries: { networkMode: "always" } },
  });
});

afterEach(() => {
  roots.splice(0).forEach((root) => act(() => root.unmount()));
  queryClient.clear();
  onlineManager.setOnline(true);
});

describe("useToggleCollectionRecipe (spec 0114 AC-9)", () => {
  beforeEach(() => {
    net.add.mockReset().mockResolvedValue({ ok: true, value: undefined });
    net.remove.mockReset().mockResolvedValue({ ok: true, value: undefined });
    queryClient.setQueryData(tickedKey, ["weekend"]);
  });

  it("offline, refuses to add, calls nothing, and unticks again", async () => {
    onlineManager.setOnline(false);
    const mutation = renderHook(() => useToggleCollectionRecipe("negroni"));

    const error = await settle(() =>
      mutation.current.mutateAsync({ collectionId: "tiki", add: true }),
    );

    expect(isOfflineError(error)).toBe(true);
    expect(net.add).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(tickedKey)).toEqual(["weekend"]);
    expect(track).not.toHaveBeenCalled();
  });

  it("offline, refuses to remove and keeps the tick", async () => {
    onlineManager.setOnline(false);
    const mutation = renderHook(() => useToggleCollectionRecipe("negroni"));

    const error = await settle(() =>
      mutation.current.mutateAsync({ collectionId: "weekend", add: false }),
    );

    expect(isOfflineError(error)).toBe(true);
    expect(net.remove).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(tickedKey)).toEqual(["weekend"]);
  });

  it("runs nothing later when the network comes back", async () => {
    onlineManager.setOnline(false);
    const mutation = renderHook(() => useToggleCollectionRecipe("negroni"));
    await settle(() => mutation.current.mutateAsync({ collectionId: "tiki", add: true }));

    await act(async () => {
      onlineManager.setOnline(true);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(net.add).not.toHaveBeenCalled();
  });

  it("still adds online", async () => {
    const mutation = renderHook(() => useToggleCollectionRecipe("negroni"));

    await settle(() => mutation.current.mutateAsync({ collectionId: "tiki", add: true }));

    expect(net.add).toHaveBeenCalledWith("tiki", "negroni");
  });
});

describe("useCreateCollection (spec 0114 AC-9)", () => {
  beforeEach(() => {
    net.create.mockReset().mockResolvedValue({ ok: true, value: { id: "c1", name: "Tiki" } });
  });

  it("offline, rejects with the offline error and creates nothing", async () => {
    onlineManager.setOnline(false);
    const mutation = renderHook(() => useCreateCollection());

    const error = await settle(() => mutation.current.mutateAsync("Tiki"));

    expect(isOfflineError(error)).toBe(true);
    expect(net.create).not.toHaveBeenCalled();
  });

  it("still creates online", async () => {
    const mutation = renderHook(() => useCreateCollection());

    await settle(() => mutation.current.mutateAsync("Tiki"));

    expect(net.create).toHaveBeenCalledWith("Tiki");
  });
});
