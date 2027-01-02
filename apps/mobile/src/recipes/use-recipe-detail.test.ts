// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
// @ts-expect-error mobile ships react-dom without @types/react-dom; Root is typed below.
import { createRoot as untypedCreateRoot } from "react-dom/client";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0114: the recipe screen's read of a recipe, online or from a saved
// copy. The Supabase RPC is the mocked boundary; the query cache,
// onlineManager, and the shared locale fallback are real.

const fetchDetail = vi.hoisted(() => vi.fn<(id: string, locale: string) => Promise<unknown>>());
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  fetchRecipeDetail: (_client: unknown, id: string, locale: string) => fetchDetail(id, locale),
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
const locale = vi.hoisted(() => ({ current: "en" }));
vi.mock("@/i18n", () => ({ useActiveLocale: () => locale.current }));

const { useRecipeDetailRead } = await import("./use-recipe-detail");
type Read = ReturnType<typeof useRecipeDetailRead>;

interface Root {
  render(node: ReactNode): void;
  unmount(): void;
}
const createRoot = untypedCreateRoot as (container: Element) => Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];

let queryClient: QueryClient;
function read(id: string) {
  const result = { current: undefined as unknown as Read };
  const Probe = () => {
    result.current = useRecipeDetailRead(id);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  roots.push(root);
  act(() =>
    root.render(createElement(QueryClientProvider, { client: queryClient }, createElement(Probe))),
  );
  return result;
}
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

const recipe = (id: string, lang: string) => ({ id, name: `${id} (${lang})`, lang });
const save = (id: string, lang: string, data: unknown = recipe(id, lang)) =>
  queryClient.setQueryData(["recipes", "detail", id, lang], data);

beforeEach(() => {
  locale.current = "en";
  onlineManager.setOnline(true);
  fetchDetail.mockReset();
  // The app's defaults (spec 0114 AC-6): nothing pauses offline.
  queryClient = new QueryClient({
    defaultOptions: { queries: { networkMode: "always", retryDelay: 0 } },
  });
});

afterEach(() => {
  roots.splice(0).forEach((root) => act(() => root.unmount()));
  queryClient.clear();
  onlineManager.setOnline(true);
});

describe("useRecipeDetailRead online", () => {
  it("shows the fetched recipe for the current locale (AC-1)", async () => {
    fetchDetail.mockImplementation(async (id, lang) => recipe(id, lang));

    const result = read("negroni");

    await waitFor(() => expect(result.current.data).toEqual(recipe("negroni", "en")));
    expect(result.current.online).toBe(true);
    expect(result.current.unavailableOffline).toBe(false);
  });

  it("keeps the error state and never falls back to another locale on a failed load (AC-11)", async () => {
    save("negroni", "es");
    fetchDetail.mockRejectedValue(new Error("server down"));

    const result = read("negroni");

    await waitFor(() => expect(result.current.status).toBe("error"), 3000);
    expect(result.current.data).toBeUndefined();
    expect(result.current.localeFallback).toBe(false);
    expect(result.current.unavailableOffline).toBe(false);
  });
});

describe("useRecipeDetailRead offline", () => {
  beforeEach(() => {
    onlineManager.setOnline(false);
    fetchDetail.mockRejectedValue(new TypeError("Network request failed"));
  });

  it("shows the saved copy in the current locale as success, with no spinner (AC-1, AC-3)", async () => {
    save("negroni", "en");

    const result = read("negroni");

    await waitFor(() => expect(result.current.status).toBe("success"));
    expect(result.current.data).toEqual(recipe("negroni", "en"));
    expect(result.current.isPending).toBe(false);
    expect(result.current.localeFallback).toBe(false);
  });

  it("falls back to a saved English copy when the current locale has none (AC-11)", async () => {
    locale.current = "ja";
    save("negroni", "fr");
    save("negroni", "en");

    const result = read("negroni");

    await waitFor(() => expect(result.current.data).toEqual(recipe("negroni", "en")));
    expect(result.current.localeFallback).toBe(true);
    expect(result.current.status).toBe("success");
  });

  it("falls back to any saved locale when there is no English copy (AC-11)", async () => {
    save("negroni", "es");

    const result = read("negroni");

    await waitFor(() => expect(result.current.data).toEqual(recipe("negroni", "es")));
    expect(result.current.localeFallback).toBe(true);
  });

  it("is not available offline when nothing is saved, at once and without a spinner (AC-10)", async () => {
    const result = read("never-opened");

    await waitFor(() => expect(result.current.unavailableOffline).toBe(true));
    expect(result.current.isPending).toBe(false);
    expect(result.current.data).toBeUndefined();
  });

  it("does not retry the fetch while offline (AC-6)", async () => {
    const result = read("never-opened");

    await waitFor(() => expect(result.current.status).toBe("error"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(fetchDetail).toHaveBeenCalledTimes(1);
  });

  it("is not available offline when the saved copy is null (the redirect lookup can't run) (AC-10)", async () => {
    save("hidden-duplicate", "en", null);

    const result = read("hidden-duplicate");

    await waitFor(() => expect(result.current.unavailableOffline).toBe(true));
    expect(result.current.data).toBeNull();
  });

  it("keeps a recipe already held after a refetch fails (AC-3)", async () => {
    save("negroni", "en");
    const result = read("negroni");
    await waitFor(() => expect(result.current.status).toBe("success"));

    await act(async () => {
      result.current.refetch();
    });
    await waitFor(() => expect(fetchDetail).toHaveBeenCalled());

    expect(result.current.data).toEqual(recipe("negroni", "en"));
    expect(result.current.status).toBe("success");
    expect(result.current.online).toBe(false);
  });
});
