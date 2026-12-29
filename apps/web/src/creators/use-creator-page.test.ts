// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CREATOR_RECIPES_PAGE_SIZE,
  creatorPageQueryKey,
  myCreatorPageQueryKey,
  type CreatorPage,
  type CreatorRecipe,
  type MyCreatorPage,
} from "@bartendingapp/shared";

// Spec 0110 on web: the creator page hooks. The Supabase calls, the session,
// the locale, and analytics are the mocked boundaries; the query cache is real.

const fetchCreatorPage = vi.fn();
const fetchCreatorRecipes = vi.fn();
const fetchMyCreatorPage = vi.fn();
const setCreatorPageHidden = vi.fn();
const fetchRecipeCreatorPublicId = vi.fn();
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  fetchCreatorPage: (...args: unknown[]) => fetchCreatorPage(...args),
  fetchCreatorRecipes: (...args: unknown[]) => fetchCreatorRecipes(...args),
  fetchMyCreatorPage: (...args: unknown[]) => fetchMyCreatorPage(...args),
  setCreatorPageHidden: (...args: unknown[]) => setCreatorPageHidden(...args),
  fetchRecipeCreatorPublicId: (...args: unknown[]) => fetchRecipeCreatorPublicId(...args),
}));
vi.mock("@/lib/supabase", () => ({ supabase: { tag: "web-client" } }));
const auth = vi.hoisted(() => ({ isLinked: true }));
vi.mock("@/auth/use-session", () => ({
  useSession: () => ({ session: { user: { id: "u-1" } }, isLinked: auth.isLinked }),
}));
vi.mock("next-intl", () => ({ useLocale: () => "en" }));
const track = vi.fn();
vi.mock("@/analytics/posthog-client", () => ({
  track: (...args: unknown[]) => track(...args),
}));

const {
  CreatorLoadError,
  CreatorSaveError,
  useCreatorPage,
  useCreatorRecipes,
  useMyCreatorPage,
  useRecipeCreatorPublicId,
  useSetCreatorPageHidden,
} = await import("./use-creator-page");

const PUBLIC_ID = "ab2cd3ef4g";
const PAGE: CreatorPage = {
  publicId: PUBLIC_ID,
  displayName: "Sam",
  contributorSince: "2026-01-02T00:00:00.000Z",
  recipeCount: 4,
  ratingAverage: 4.5,
  ratingCount: 6,
  commentCount: 2,
  isOwner: false,
  ownerStatus: null,
};
const MINE: MyCreatorPage = { publicId: PUBLIC_ID, hidden: false, status: "live" };
const recipe = (n: number): CreatorRecipe => ({
  id: `r-${n}`,
  name: `Drink ${n}`,
  baseName: `Drink ${n}`,
  imageUrl: null,
  alcoholicStatus: "alcoholic",
  ratingAverage: null,
  ratingCount: 0,
  createdAt: "2026-02-01T00:00:00.000Z",
});
const recipes = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => recipe(from + index));

let queryClient: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: queryClient }, children);

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  [
    fetchCreatorPage,
    fetchCreatorRecipes,
    fetchMyCreatorPage,
    setCreatorPageHidden,
    fetchRecipeCreatorPublicId,
    track,
  ].forEach((mock) => mock.mockReset());
  auth.isLinked = true;
});

afterEach(() => {
  cleanup();
  queryClient.clear();
});

describe("useCreatorPage", () => {
  it("returns the page row (AC-1)", async () => {
    fetchCreatorPage.mockResolvedValue({ ok: true, value: PAGE });

    const { result } = renderHook(() => useCreatorPage(PUBLIC_ID), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(PAGE);
    expect(fetchCreatorPage).toHaveBeenCalledWith({ tag: "web-client" }, PUBLIC_ID, false);
  });

  it("reads not found as null data, not an error (AC-5)", async () => {
    fetchCreatorPage.mockResolvedValue({ ok: false, error: "not_found" });

    const { result } = renderHook(() => useCreatorPage(PUBLIC_ID), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });

  it("keeps a failed load as an error with its kind, apart from not found (AC-18)", async () => {
    fetchCreatorPage.mockResolvedValue({ ok: false, error: "network" });

    const { result } = renderHook(() => useCreatorPage(PUBLIC_ID), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(CreatorLoadError);
    expect((result.current.error as InstanceType<typeof CreatorLoadError>).kind).toBe("network");
  });

  it("starts the unfiltered row from the server copy without a request", () => {
    const { result } = renderHook(() => useCreatorPage(PUBLIC_ID, { initialPage: PAGE }), {
      wrapper,
    });

    expect(result.current.data).toEqual(PAGE);
    expect(fetchCreatorPage).not.toHaveBeenCalled();
  });

  it("never shows the unfiltered server copy in mocktails mode (AC-10)", async () => {
    const filtered = { ...PAGE, recipeCount: 1 };
    fetchCreatorPage.mockResolvedValue({ ok: true, value: filtered });

    const { result } = renderHook(
      () => useCreatorPage(PUBLIC_ID, { mocktailsOnly: true, initialPage: PAGE }),
      { wrapper },
    );

    expect(result.current.data).toBeUndefined();
    await waitFor(() => expect(result.current.data).toEqual(filtered));
    expect(fetchCreatorPage).toHaveBeenCalledWith({ tag: "web-client" }, PUBLIC_ID, true);
  });

  it("sends no request while disabled", async () => {
    renderHook(() => useCreatorPage(PUBLIC_ID, { enabled: false }), { wrapper });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(fetchCreatorPage).not.toHaveBeenCalled();
  });
});

describe("useCreatorRecipes paging (AC-2)", () => {
  it("offers Load more after a full page, at the next offset", async () => {
    fetchCreatorRecipes
      .mockResolvedValueOnce({ ok: true, value: recipes(CREATOR_RECIPES_PAGE_SIZE) })
      .mockResolvedValueOnce({ ok: true, value: recipes(2, CREATOR_RECIPES_PAGE_SIZE) });
    const { result } = renderHook(
      () =>
        useCreatorRecipes(PUBLIC_ID, {
          mocktailsOnly: false,
          initialRecipes: undefined,
          enabled: true,
        }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));

    await act(() => result.current.fetchNextPage());

    expect(fetchCreatorRecipes).toHaveBeenLastCalledWith(
      { tag: "web-client" },
      {
        publicId: PUBLIC_ID,
        locale: "en",
        offset: CREATOR_RECIPES_PAGE_SIZE,
        mocktailsOnly: false,
      },
    );
    await waitFor(() => expect(result.current.hasNextPage).toBe(false));
    expect(result.current.data?.pages.flat()).toHaveLength(CREATOR_RECIPES_PAGE_SIZE + 2);
  });

  it("hides Load more when the first page comes back short", async () => {
    fetchCreatorRecipes.mockResolvedValue({ ok: true, value: recipes(3) });

    const { result } = renderHook(
      () =>
        useCreatorRecipes(PUBLIC_ID, {
          mocktailsOnly: false,
          initialRecipes: undefined,
          enabled: true,
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(false);
  });

  it("keeps the loaded rows when Load more fails (AC-18)", async () => {
    fetchCreatorRecipes
      .mockResolvedValueOnce({ ok: true, value: recipes(CREATOR_RECIPES_PAGE_SIZE) })
      .mockResolvedValueOnce({ ok: false, error: "network" });
    const { result } = renderHook(
      () =>
        useCreatorRecipes(PUBLIC_ID, {
          mocktailsOnly: false,
          initialRecipes: undefined,
          enabled: true,
        }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    // The screen reads the flag on render; TanStack only re-renders for fields already read.
    expect(result.current.isFetchNextPageError).toBe(false);

    await act(() => result.current.fetchNextPage());

    await waitFor(() => expect(result.current.isFetchNextPageError).toBe(true));
    expect(result.current.data?.pages.flat()).toHaveLength(CREATOR_RECIPES_PAGE_SIZE);
  });

  it("seeds the first page from the server copy only when unfiltered (AC-10)", () => {
    const seed = recipes(2);
    fetchCreatorRecipes.mockResolvedValue({ ok: true, value: [] });

    const unfiltered = renderHook(
      () =>
        useCreatorRecipes(PUBLIC_ID, { mocktailsOnly: false, initialRecipes: seed, enabled: true }),
      { wrapper },
    );
    const filtered = renderHook(
      () =>
        useCreatorRecipes(PUBLIC_ID, { mocktailsOnly: true, initialRecipes: seed, enabled: true }),
      { wrapper },
    );

    expect(unfiltered.result.current.data?.pages).toEqual([seed]);
    expect(filtered.result.current.data).toBeUndefined();
  });
});

describe("useRecipeCreatorPublicId (AC-4, AC-11)", () => {
  it("shows the server id first, then the viewer's answer", async () => {
    fetchRecipeCreatorPublicId.mockResolvedValue({ ok: true, value: null });

    const { result } = renderHook(() => useRecipeCreatorPublicId("rec-1", PUBLIC_ID, true), {
      wrapper,
    });

    expect(result.current.data).toBe(PUBLIC_ID);
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false));
    expect(result.current.data).toBeNull();
  });
});

describe("useMyCreatorPage (AC-7)", () => {
  it("sends no request for a guest", async () => {
    auth.isLinked = false;

    const { result } = renderHook(() => useMyCreatorPage(), { wrapper });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(fetchMyCreatorPage).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe("idle");
  });

  it("returns null for a person with no creator page", async () => {
    fetchMyCreatorPage.mockResolvedValue({ ok: true, value: null });

    const { result } = renderHook(() => useMyCreatorPage(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });
});

describe("useSetCreatorPageHidden (AC-5, AC-17, AC-18)", () => {
  it("flips the cached row at once, before the save returns", async () => {
    queryClient.setQueryData(myCreatorPageQueryKey, MINE);
    setCreatorPageHidden.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useSetCreatorPageHidden(), { wrapper });

    act(() => result.current.mutate(true));

    await waitFor(() =>
      expect(queryClient.getQueryData(myCreatorPageQueryKey)).toEqual({ ...MINE, hidden: true }),
    );
  });

  it("tracks the change with only the hidden value after a successful save", async () => {
    queryClient.setQueryData(myCreatorPageQueryKey, MINE);
    setCreatorPageHidden.mockResolvedValue({ ok: true, hidden: true });
    const { result } = renderHook(() => useSetCreatorPageHidden(), { wrapper });

    await act(() => result.current.mutateAsync(true));

    expect(setCreatorPageHidden).toHaveBeenCalledWith({ tag: "web-client" }, true);
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("creator_page_visibility_changed", { hidden: true });
  });

  it("rolls the switch back and tracks nothing when the save fails", async () => {
    queryClient.setQueryData(myCreatorPageQueryKey, MINE);
    setCreatorPageHidden.mockResolvedValue({ ok: false, error: "network" });
    const { result } = renderHook(() => useSetCreatorPageHidden(), { wrapper });

    let failure: unknown;
    await act(async () => {
      await result.current.mutateAsync(true).catch((error: unknown) => {
        failure = error;
      });
    });

    expect(queryClient.getQueryData(myCreatorPageQueryKey)).toEqual(MINE);
    expect(failure).toBeInstanceOf(CreatorSaveError);
    expect((failure as InstanceType<typeof CreatorSaveError>).kind).toBe("network");
    expect(track).not.toHaveBeenCalled();
  });

  it("refetches the creator queries and every credit link once it settles", async () => {
    queryClient.setQueryData(myCreatorPageQueryKey, MINE);
    queryClient.setQueryData(creatorPageQueryKey(PUBLIC_ID, false), PAGE);
    queryClient.setQueryData(["recipe-detail", "rec-1", "creator"], PUBLIC_ID);
    queryClient.setQueryData(["recipes", "other"], "untouched");
    setCreatorPageHidden.mockResolvedValue({ ok: true, hidden: true });
    const { result } = renderHook(() => useSetCreatorPageHidden(), { wrapper });

    await act(() => result.current.mutateAsync(true));

    const stale = (key: readonly unknown[]) => queryClient.getQueryState(key)?.isInvalidated;
    expect(stale(creatorPageQueryKey(PUBLIC_ID, false))).toBe(true);
    expect(stale(["recipe-detail", "rec-1", "creator"])).toBe(true);
    expect(stale(["recipes", "other"])).toBe(false);
  });

  it("refuses to save offline and leaves the switch as it was", async () => {
    queryClient.setQueryData(myCreatorPageQueryKey, MINE);
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const { result } = renderHook(() => useSetCreatorPageHidden(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(true).catch(() => undefined);
    });
    onLine.mockRestore();

    expect(setCreatorPageHidden).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(myCreatorPageQueryKey)).toEqual(MINE);
  });
});
