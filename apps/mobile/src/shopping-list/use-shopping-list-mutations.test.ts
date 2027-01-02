// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
// @ts-expect-error mobile ships react-dom without @types/react-dom; Root is typed below.
import { createRoot as untypedCreateRoot } from "react-dom/client";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isOfflineError } from "@bartendingapp/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0114 AC-9: offline, adding to the shopping list is refused, the
// optimistic add rolls back, and nothing runs later. Supabase is the mocked
// boundary; the query cache is real.

const add = vi.hoisted(() => vi.fn());
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  addShoppingListItem: (_client: unknown, id: string) => add(id),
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

const { useAddShoppingListItem } = await import("./use-shopping-list-mutations");
const { shoppingListQueryKey } = await import("./use-shopping-list");
const { plainShoppingListItem } = await import("@bartendingapp/shared");
const listKey = shoppingListQueryKey("en", false);
const lime = plainShoppingListItem("lime", "Lime");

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

describe("useAddShoppingListItem (spec 0114 AC-9)", () => {
  beforeEach(() => {
    add.mockReset().mockResolvedValue({ ok: true, value: undefined });
    queryClient.setQueryData(listKey, [lime]);
  });

  it("offline, rejects with the offline error, calls nothing, and rolls the add back", async () => {
    onlineManager.setOnline(false);
    const mutation = renderHook(() => useAddShoppingListItem());

    const error = await settle(() =>
      mutation.current.mutateAsync({ ingredientId: "gin", name: "Gin" }),
    );

    expect(isOfflineError(error)).toBe(true);
    expect(add).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(listKey)).toEqual([lime]);
  });

  it("runs nothing later when the network comes back", async () => {
    onlineManager.setOnline(false);
    const mutation = renderHook(() => useAddShoppingListItem());
    await settle(() => mutation.current.mutateAsync({ ingredientId: "gin", name: "Gin" }));

    await act(async () => {
      onlineManager.setOnline(true);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(add).not.toHaveBeenCalled();
  });

  it("still adds online", async () => {
    const mutation = renderHook(() => useAddShoppingListItem());

    await settle(() => mutation.current.mutateAsync({ ingredientId: "gin", name: "Gin" }));

    expect(add).toHaveBeenCalledWith("gin");
  });
});
