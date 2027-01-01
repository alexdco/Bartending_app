// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
// @ts-expect-error mobile ships react-dom without @types/react-dom; Root is typed below.
import { createRoot as untypedCreateRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0024: the mobile rating mutation, mirroring the web one. A small
// renderHook on the mobile app's own react-dom (Testing Library's react-dom
// is a different React copy here), as in use-collection-reorder.test.ts. The
// shared submitRating call is the mocked boundary; the query cache is real.

const shared = vi.hoisted(() => ({ submitRating: vi.fn() }));
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  submitRating: (...args: unknown[]) => shared.submitRating(...args),
}));
vi.mock("@/lib/supabase", () => ({ supabase: { tag: "mobile-client" } }));

const { useSubmitRating } = await import("./use-rating-mutations");
const { myRatingQueryKey, ratingSummaryQueryKey } = await import("./use-ratings");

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

const RECIPE = "recipe-1";
const MINE_KEY = myRatingQueryKey(RECIPE);
const SUMMARY_KEY = ratingSummaryQueryKey(RECIPE);
const RECS_KEY = ["recommendations", "detail", RECIPE];

const setup = (current: number | null) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient.setQueryData(MINE_KEY, current);
  queryClient.setQueryData(SUMMARY_KEY, { average: 5, count: 1 });
  queryClient.setQueryData(RECS_KEY, []);
  const isStale = (key: readonly unknown[]) =>
    queryClient.getQueryState(key)?.isInvalidated ?? false;
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  return { ...renderHook(() => useSubmitRating(RECIPE), { wrapper }), queryClient, isStale };
};

beforeEach(() => {
  shared.submitRating.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
});

describe("useSubmitRating (mobile)", () => {
  it("sends the score for this recipe through the mobile Supabase client (AC-1)", async () => {
    const { result } = setup(null);

    await act(() => result.current.mutateAsync({ score: 5 }));

    expect(shared.submitRating).toHaveBeenCalledWith({ tag: "mobile-client" }, RECIPE, 5);
  });

  it("shows the new score before the server answers (AC-4)", async () => {
    let finish!: () => void;
    shared.submitRating.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    const { result, queryClient } = setup(5);

    act(() => result.current.mutate({ score: 2 }));

    await waitFor(() => expect(queryClient.getQueryData(MINE_KEY)).toBe(2));
    await act(async () => finish());
  });

  it("puts the previous score back when the save fails", async () => {
    shared.submitRating.mockRejectedValue(new Error("network down"));
    const { result, queryClient } = setup(5);

    act(() => result.current.mutate({ score: 2 }));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(queryClient.getQueryData(MINE_KEY)).toBe(5);
  });

  it("refreshes my rating, the average and count, and recommendations after saving (AC-4, AC-6)", async () => {
    const { result, isStale } = setup(null);

    await act(() => result.current.mutateAsync({ score: 4 }));

    await waitFor(() => expect(isStale(RECS_KEY)).toBe(true));
    expect(isStale(MINE_KEY)).toBe(true);
    expect(isStale(SUMMARY_KEY)).toBe(true);
  });
});
