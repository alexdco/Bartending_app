// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SaveRecipeVersionInput } from "@bartendingapp/shared";

// Spec 0083 AC-5 and AC-14: a save or delete made while the browser is offline
// must settle as a failure, so the editor shows "Couldn't save your version"
// (or "Couldn't delete") instead of staying on "Saving" until the network
// returns. TanStack Query pauses mutations offline by default; these hooks opt
// out with `networkMode: "always"`. The Supabase client is the mocked boundary:
// offline, supabase-js resolves with a fetch error rather than throwing.

const FETCH_ERROR = { message: "TypeError: Failed to fetch", details: "", hint: "", code: "" };

const rpc = vi.fn();
const deleteSelect = vi.fn();
const from = vi.fn(() => ({
  delete: () => ({ eq: () => ({ select: deleteSelect }) }),
}));

vi.mock("@/lib/supabase", () => ({ supabase: { rpc, from } }));
vi.mock("@/analytics/posthog-client", () => ({ track: vi.fn() }));
vi.mock("@/auth/use-session", () => ({ useSession: () => ({ session: null }) }));
vi.mock("@/mocktails/use-mocktails-query", () => ({
  useMocktailsQuery: () => ({ mocktailsOnly: false, ready: true }),
}));

const { track } = await import("@/analytics/posthog-client");
const { useSaveRecipeVersion, useDeleteRecipeVersion } = await import("./use-recipe-versions");

const RECIPE_ID = "b7e87815-6316-4b9e-988c-6b3d4dfb44fe";
const VERSION_ID = "1914199a-098f-434e-97b1-0c39f89eea28";

const SAVE_INPUT: SaveRecipeVersionInput = {
  id: VERSION_ID,
  recipeId: RECIPE_ID,
  origin: "recipe_page",
  expectedUpdatedAt: null,
  draft: {
    name: "My secret Negroni",
    instructions: "Stir with ice.",
    lines: [
      {
        key: "a",
        ingredientId: "11111111-1111-4111-8111-111111111111",
        name: "Gin",
        measure: "1 oz",
      },
      { key: "b", ingredientId: null, name: "Grandma's bitters", measure: "2 dashes" },
    ],
  },
};

function wrapper({ children }: { children: ReactNode }) {
  // A fresh client per test, retries off so a failure settles at once.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return createElement(QueryClientProvider, { client }, children);
}

beforeEach(() => {
  rpc.mockReset();
  deleteSelect.mockReset();
  vi.mocked(track).mockReset();
});

afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
});

describe("useSaveRecipeVersion", () => {
  it("settles as a failed save while offline instead of pausing on Saving (AC-5)", async () => {
    onlineManager.setOnline(false);
    rpc.mockResolvedValue({ data: null, error: FETCH_ERROR });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHook(() => useSaveRecipeVersion(), { wrapper });

    result.current.mutate(SAVE_INPUT);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.isPaused).toBe(false);
    expect(result.current.data).toMatchObject({ ok: false, error: "unknown" });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("does not send an analytics event when the save fails (AC-22)", async () => {
    onlineManager.setOnline(false);
    rpc.mockResolvedValue({ data: null, error: FETCH_ERROR });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHook(() => useSaveRecipeVersion(), { wrapper });

    result.current.mutate(SAVE_INPUT);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(track).not.toHaveBeenCalled();
  });

  it("returns the saved id and sends recipe_version_saved with no version text (AC-5, AC-22)", async () => {
    rpc.mockResolvedValue({
      data: { id: VERSION_ID, updated_at: "2026-12-05T12:00:00Z" },
      error: null,
    });
    const { result } = renderHook(() => useSaveRecipeVersion(), { wrapper });

    result.current.mutate(SAVE_INPUT);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({
      ok: true,
      value: { id: VERSION_ID, updatedAt: "2026-12-05T12:00:00Z" },
    });
    expect(track).toHaveBeenCalledWith("recipe_version_saved", {
      action: "created",
      origin: "recipe_page",
      recipe_id: RECIPE_ID,
      line_count: 2,
      free_text_line_count: 1,
    });
    const sent = JSON.stringify(vi.mocked(track).mock.calls);
    expect(sent).not.toMatch(/secret|Grandma|Stir with ice/);
  });
});

describe("useDeleteRecipeVersion", () => {
  it("settles as a failed delete while offline instead of pausing (AC-14)", async () => {
    onlineManager.setOnline(false);
    deleteSelect.mockResolvedValue({ data: null, error: FETCH_ERROR });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHook(() => useDeleteRecipeVersion(), { wrapper });

    result.current.mutate({ id: VERSION_ID, recipeId: RECIPE_ID });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.isPaused).toBe(false);
    expect(result.current.data).toMatchObject({ ok: false, error: "unknown" });
    expect(from).toHaveBeenCalledWith("recipe_versions");
    expect(track).not.toHaveBeenCalled();
  });

  it("sends recipe_version_deleted with only the recipe id after a delete (AC-14, AC-22)", async () => {
    deleteSelect.mockResolvedValue({ data: [{ id: VERSION_ID }], error: null });
    const { result } = renderHook(() => useDeleteRecipeVersion(), { wrapper });

    result.current.mutate({ id: VERSION_ID, recipeId: RECIPE_ID });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ ok: true, value: null });
    expect(track).toHaveBeenCalledWith("recipe_version_deleted", { recipe_id: RECIPE_ID });
  });

  it("reports not_found when no row was deleted (AC-14)", async () => {
    deleteSelect.mockResolvedValue({ data: [], error: null });
    const { result } = renderHook(() => useDeleteRecipeVersion(), { wrapper });

    result.current.mutate({ id: VERSION_ID, recipeId: RECIPE_ID });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ ok: false, error: "not_found" });
    expect(track).not.toHaveBeenCalled();
  });
});
