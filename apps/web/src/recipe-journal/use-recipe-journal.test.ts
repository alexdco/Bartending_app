// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  recipeJournalQueryKey,
  type JournalEntry,
  type RecipeJournal,
} from "@bartendingapp/shared";

// Spec 0103 AC-13 and AC-15: Log it pressed while the browser is offline must
// settle as a failure, so guided mode (and the recipe page) shows "Couldn't log
// {drink}, try again" with the button active, instead of staying disabled until
// the network returns and then logging quietly. TanStack Query pauses mutations
// offline by default; `useLogMake` opts out with `networkMode: "always"`. The
// Supabase client is the mocked boundary: offline, supabase-js resolves with a
// fetch error rather than throwing.

const FETCH_ERROR = { message: "TypeError: Failed to fetch", details: "", hint: "", code: "" };

const single = vi.fn();
const from = vi.fn(() => ({
  insert: () => ({ select: () => ({ single }) }),
}));

vi.mock("@/lib/supabase", () => ({ supabase: { from } }));
vi.mock("@/analytics/posthog-client", () => ({ track: vi.fn() }));
vi.mock("next-intl", () => ({ useLocale: () => "en" }));
vi.mock("@/auth/use-session", () => ({ useSession: () => ({ session: null }) }));
vi.mock("@/mocktails/use-mocktails-query", () => ({
  useMocktailsQuery: () => ({ mocktailsOnly: false, ready: true }),
}));

const { track } = await import("@/analytics/posthog-client");
const { useLogMake } = await import("./use-recipe-journal");

const RECIPE_ID = "2317f8d5-6bb2-42d3-9e84-7910f7ede2e9";

const ENTRY: JournalEntry = {
  id: "0b6f4d3e-6a43-4c55-9d0e-3f1b2a8c7d10",
  madeOn: "2026-12-21",
  comment: null,
  createdAt: "2026-12-21T20:00:00.000Z",
};

const EMPTY_JOURNAL: RecipeJournal = { noteBody: null, makeCount: 0, lastMadeOn: null, latest: [] };
const LIMIT_ERROR = { message: "made_it_limit", details: "", hint: "", code: "P0001" };
const SAVED_ROW = {
  id: ENTRY.id,
  made_on: ENTRY.madeOn,
  comment: null,
  created_at: ENTRY.createdAt,
};

// A fresh client per test, retries off so a failure settles at once; kept in
// scope so a test can read the optimistic journal cache.
let client: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return createElement(QueryClientProvider, { client }, children);
}

function cachedJournal(): RecipeJournal | undefined {
  return client.getQueryData<RecipeJournal>(recipeJournalQueryKey(RECIPE_ID));
}

beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData(recipeJournalQueryKey(RECIPE_ID), EMPTY_JOURNAL);
  single.mockReset();
  vi.mocked(track).mockReset();
});

afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
});

describe("useLogMake", () => {
  it("settles as a failed log while offline instead of pausing (AC-13, AC-15)", async () => {
    onlineManager.setOnline(false);
    single.mockResolvedValue({ data: null, error: FETCH_ERROR });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHook(() => useLogMake(RECIPE_ID, "guided_mode"), { wrapper });

    result.current.mutate(ENTRY);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.isPaused).toBe(false);
    expect(result.current.data).toMatchObject({ ok: false });
    expect(single).toHaveBeenCalledTimes(1);
    expect(track).not.toHaveBeenCalled();
  });

  it("takes the optimistic entry back out of the panel when the offline log fails (AC-13)", async () => {
    onlineManager.setOnline(false);
    single.mockResolvedValue({ data: null, error: FETCH_ERROR });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHook(() => useLogMake(RECIPE_ID, "guided_mode"), { wrapper });

    result.current.mutate(ENTRY);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(cachedJournal()).toEqual(EMPTY_JOURNAL);
  });

  it("logs the make, keeps it in the panel, and sends drink_logged with its source (AC-13, AC-17)", async () => {
    single.mockResolvedValue({ data: SAVED_ROW, error: null });
    const { result } = renderHook(() => useLogMake(RECIPE_ID, "guided_mode"), { wrapper });

    result.current.mutate(ENTRY);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ ok: true, value: ENTRY });
    expect(cachedJournal()).toMatchObject({
      makeCount: 1,
      lastMadeOn: ENTRY.madeOn,
      latest: [ENTRY],
    });
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("drink_logged", {
      recipe_id: RECIPE_ID,
      source: "guided_mode",
    });
  });

  it("defaults the drink_logged source to the recipe page", async () => {
    single.mockResolvedValue({ data: SAVED_ROW, error: null });
    const { result } = renderHook(() => useLogMake(RECIPE_ID), { wrapper });

    result.current.mutate(ENTRY);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(track).toHaveBeenCalledWith("drink_logged", {
      recipe_id: RECIPE_ID,
      source: "recipe_page",
    });
  });

  it("returns the daily limit failure, reverts the entry, and sends no event (AC-13)", async () => {
    single.mockResolvedValue({ data: null, error: LIMIT_ERROR });
    const { result } = renderHook(() => useLogMake(RECIPE_ID, "guided_mode"), { wrapper });

    result.current.mutate(ENTRY);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toMatchObject({ ok: false, error: "made_it_limit" });
    expect(cachedJournal()).toEqual(EMPTY_JOURNAL);
    expect(track).not.toHaveBeenCalled();
  });

  it("sends the entry id, recipe, and local date to made_it_entries", async () => {
    const insert = vi.fn(() => ({ select: () => ({ single }) }));
    from.mockImplementationOnce(() => ({ insert }));
    single.mockResolvedValue({ data: SAVED_ROW, error: null });
    const { result } = renderHook(() => useLogMake(RECIPE_ID, "guided_mode"), { wrapper });

    result.current.mutate(ENTRY);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(from).toHaveBeenCalledWith("made_it_entries");
    expect(insert).toHaveBeenCalledWith({
      id: ENTRY.id,
      recipe_id: RECIPE_ID,
      made_on: ENTRY.madeOn,
    });
  });
});
