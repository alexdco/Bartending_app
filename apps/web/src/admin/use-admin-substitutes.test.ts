// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RankedSubstitute } from "@bartendingapp/shared";

// Spec 0087 AC-6 and AC-7: a save or a "Mark as not reviewed" reloads the
// editor detail and the Swaps list from the database, and only on success.
// Spec 0086 AC-10 (web AGENTS.md): admin edits never run or queue offline.
// The shared Supabase calls are the mocked boundary; the query cache is real.

const shared = vi.hoisted(() => ({
  saveAdminSubstitutes: vi.fn(),
  clearAdminSubstitutesReview: vi.fn(),
}));
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  saveAdminSubstitutes: (...args: unknown[]) => shared.saveAdminSubstitutes(...args),
  clearAdminSubstitutesReview: (...args: unknown[]) => shared.clearAdminSubstitutesReview(...args),
}));
vi.mock("@/lib/supabase", () => ({ supabase: { tag: "web-client" } }));

const { useClearAdminSubstitutesReview, useSaveAdminSubstitutes } =
  await import("./use-admin-substitutes");

const LIME = "00000000-0000-4000-8000-000000000002";
const OTHER = "00000000-0000-4000-8000-000000000009";
const SWAPS: readonly RankedSubstitute[] = [
  { substituteIngredientId: "lemon", rank: 1, ratio: 1, note: null },
];

const setBrowserOnline = (online: boolean) => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);
  onlineManager.setOnline(online);
};

// Seeds the editor detail, the list, and another ingredient's detail so the
// test can see which ones a write marks stale.
const renderWithCache = <T>(hook: () => T) => {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const keys = {
    detail: ["ingredient-substitutes", "admin", "detail", LIME],
    list: ["ingredient-substitutes", "admin", "list", { page: 0 }],
    otherDetail: ["ingredient-substitutes", "admin", "detail", OTHER],
    candidates: ["ingredient-substitutes", "admin", "candidates"],
  };
  Object.values(keys).forEach((key) => queryClient.setQueryData(key, { seeded: true }));
  const isStale = (key: readonly unknown[]) =>
    queryClient.getQueryState(key)?.isInvalidated ?? false;
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  return { ...renderHook(hook, { wrapper }), keys, isStale };
};

beforeEach(() => {
  shared.saveAdminSubstitutes.mockReset().mockResolvedValue({ ok: true });
  shared.clearAdminSubstitutesReview.mockReset().mockResolvedValue({ ok: true });
});

afterEach(() => {
  cleanup();
  setBrowserOnline(true);
  vi.restoreAllMocks();
});

describe("useSaveAdminSubstitutes", () => {
  // covers: AC-6
  it("sends the whole ranked list for the ingredient through the shared call", async () => {
    const { result } = renderWithCache(() => useSaveAdminSubstitutes(LIME));

    await act(() => result.current.mutateAsync(SWAPS));

    expect(shared.saveAdminSubstitutes).toHaveBeenCalledWith({ tag: "web-client" }, LIME, SWAPS);
    await waitFor(() => expect(result.current.data).toEqual({ ok: true }));
  });

  // covers: AC-6 (on success the page reloads the ingredient from the database)
  it("marks this ingredient's detail and the list stale after a successful save", async () => {
    const { result, keys, isStale } = renderWithCache(() => useSaveAdminSubstitutes(LIME));

    await act(() => result.current.mutateAsync(SWAPS));

    expect(isStale(keys.detail)).toBe(true);
    expect(isStale(keys.list)).toBe(true);
    expect(isStale(keys.otherDetail)).toBe(false);
    expect(isStale(keys.candidates)).toBe(false);
  });

  // covers: AC-6 (a failed save keeps every unsaved edit on screen, so nothing reloads)
  it("keeps the cache when the save returns an error", async () => {
    shared.saveAdminSubstitutes.mockResolvedValue({
      ok: false,
      message: "ranks break placement rule",
    });
    const { result, keys, isStale } = renderWithCache(() => useSaveAdminSubstitutes(LIME));

    await act(() => result.current.mutateAsync(SWAPS));

    await waitFor(() =>
      expect(result.current.data).toEqual({ ok: false, message: "ranks break placement rule" }),
    );
    expect(isStale(keys.detail)).toBe(false);
    expect(isStale(keys.list)).toBe(false);
  });

  // spec 0086 AC-10, web AGENTS.md: mutation hooks refuse to run offline
  it("does not pause a save made offline", async () => {
    setBrowserOnline(false);
    const { result } = renderWithCache(() => useSaveAdminSubstitutes(LIME));

    act(() => result.current.mutate(SWAPS));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(result.current.isPaused).toBe(false);
    expect(shared.saveAdminSubstitutes).not.toHaveBeenCalled();
    await waitFor(() => expect(result.current.data).toEqual({ ok: false, message: "offline" }));
  });

  // spec 0086 AC-10: nothing queued offline is replayed on reconnect
  it("does not replay an offline save once the browser reconnects", async () => {
    setBrowserOnline(false);
    const { result } = renderWithCache(() => useSaveAdminSubstitutes(LIME));

    act(() => result.current.mutate(SWAPS));
    await new Promise((resolve) => setTimeout(resolve, 20));
    act(() => setBrowserOnline(true));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(shared.saveAdminSubstitutes).not.toHaveBeenCalled();
  });
});

describe("useClearAdminSubstitutesReview", () => {
  // covers: AC-7
  it("clears the review and marks the detail and the list stale on success", async () => {
    const { result, keys, isStale } = renderWithCache(() => useClearAdminSubstitutesReview(LIME));

    await act(() => result.current.mutateAsync());

    expect(shared.clearAdminSubstitutesReview).toHaveBeenCalledWith({ tag: "web-client" }, LIME);
    expect(isStale(keys.detail)).toBe(true);
    expect(isStale(keys.list)).toBe(true);
  });

  it("keeps the cache when clearing returns an error", async () => {
    shared.clearAdminSubstitutesReview.mockResolvedValue({ ok: false, message: "not authorized" });
    const { result, keys, isStale } = renderWithCache(() => useClearAdminSubstitutesReview(LIME));

    await act(() => result.current.mutateAsync());

    await waitFor(() =>
      expect(result.current.data).toEqual({ ok: false, message: "not authorized" }),
    );
    expect(isStale(keys.detail)).toBe(false);
  });

  // spec 0086 AC-10
  it("does not pause or replay a clear made offline", async () => {
    setBrowserOnline(false);
    const { result } = renderWithCache(() => useClearAdminSubstitutesReview(LIME));

    act(() => result.current.mutate());
    await new Promise((resolve) => setTimeout(resolve, 20));
    const pausedOffline = result.current.isPaused;
    act(() => setBrowserOnline(true));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(pausedOffline).toBe(false);
    expect(shared.clearAdminSubstitutesReview).not.toHaveBeenCalled();
  });
});
