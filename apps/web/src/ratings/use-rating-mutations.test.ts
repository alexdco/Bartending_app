// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0024: the web rating mutation. The shared submitRating call is the
// mocked boundary; the query cache is real, so these tests see the same
// optimistic value, rollback, and invalidation the recipe page does.

const shared = vi.hoisted(() => ({ submitRating: vi.fn() }));
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  submitRating: (...args: unknown[]) => shared.submitRating(...args),
}));
vi.mock("@/lib/supabase", () => ({ supabase: { tag: "web-client" } }));

const { useSubmitRating } = await import("./use-rating-mutations");
const { myRatingQueryKey, ratingSummaryQueryKey } = await import("./use-ratings");

const RECIPE = "recipe-1";
const MINE_KEY = myRatingQueryKey(RECIPE);
const SUMMARY_KEY = ratingSummaryQueryKey(RECIPE);
const RECS_KEY = ["recommendations", "detail", RECIPE];
const OTHER_MINE_KEY = myRatingQueryKey("recipe-2");

interface Deferred {
  readonly promise: Promise<void>;
  readonly resolve: () => void;
  readonly reject: (error: unknown) => void;
}
const deferred = (): Deferred => {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const setup = (current: number | null) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient.setQueryData(MINE_KEY, current);
  queryClient.setQueryData(SUMMARY_KEY, { average: 5, count: 1 });
  queryClient.setQueryData(RECS_KEY, []);
  queryClient.setQueryData(OTHER_MINE_KEY, 3);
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

describe("useSubmitRating", () => {
  it("sends the score for this recipe through the web Supabase client (AC-1)", async () => {
    const { result } = setup(null);

    await act(() => result.current.mutateAsync({ score: 4 }));

    expect(shared.submitRating).toHaveBeenCalledWith({ tag: "web-client" }, RECIPE, 4);
  });

  it("shows the new score in the picker before the server answers (AC-4)", async () => {
    const pending = deferred();
    shared.submitRating.mockReturnValue(pending.promise);
    const { result, queryClient } = setup(5);

    act(() => result.current.mutate({ score: 2 }));

    await waitFor(() => expect(queryClient.getQueryData(MINE_KEY)).toBe(2));
    await act(async () => pending.resolve());
  });

  it("puts the previous score back when the save fails", async () => {
    shared.submitRating.mockRejectedValue(new Error("network down"));
    const { result, queryClient } = setup(5);

    act(() => result.current.mutate({ score: 2 }));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(queryClient.getQueryData(MINE_KEY)).toBe(5);
  });

  it("puts back an empty picker when a first rating fails", async () => {
    shared.submitRating.mockRejectedValue(new Error("network down"));
    const { result, queryClient } = setup(null);

    act(() => result.current.mutate({ score: 3 }));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(queryClient.getQueryData(MINE_KEY)).toBeNull();
  });

  it("refreshes my rating, the average and count, and recommendations after saving (AC-4, AC-6)", async () => {
    const { result, isStale } = setup(null);

    await act(() => result.current.mutateAsync({ score: 5 }));

    await waitFor(() => expect(isStale(RECS_KEY)).toBe(true));
    expect(isStale(MINE_KEY)).toBe(true);
    expect(isStale(SUMMARY_KEY)).toBe(true);
  });

  it("refreshes the same queries after a failed save too", async () => {
    shared.submitRating.mockRejectedValue(new Error("network down"));
    const { result, isStale } = setup(4);

    act(() => result.current.mutate({ score: 1 }));

    await waitFor(() => expect(isStale(SUMMARY_KEY)).toBe(true));
    expect(isStale(RECS_KEY)).toBe(true);
  });

  it("leaves another recipe's rating alone", async () => {
    const { result, isStale, queryClient } = setup(null);

    await act(() => result.current.mutateAsync({ score: 5 }));

    expect(isStale(OTHER_MINE_KEY)).toBe(false);
    expect(queryClient.getQueryData(OTHER_MINE_KEY)).toBe(3);
  });

  it("reports pending while the save is in flight, so the picker can disable itself", async () => {
    const pending = deferred();
    shared.submitRating.mockReturnValue(pending.promise);
    const { result } = setup(null);

    act(() => result.current.mutate({ score: 4 }));

    await waitFor(() => expect(result.current.isPending).toBe(true));
    await act(async () => pending.resolve());
    await waitFor(() => expect(result.current.isPending).toBe(false));
  });
});
