// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
// @ts-expect-error mobile ships react-dom without @types/react-dom; Root is typed below.
import { createRoot as untypedCreateRoot } from "react-dom/client";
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

// Mobile resolves its own React (and react-dom) copy, which differs from the
// root copy @testing-library/react renders with, so hooks render here through
// mobile's react-dom directly.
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

// Spec 0110 on mobile: the creator page hooks under mocktails mode, Load
// more, and the optimistic Show or Hide switch. The Supabase calls, the
// session, the locale, analytics, and the mocktails flag are the mocked
// boundaries; the query cache is real.

const fetchCreatorPage = vi.fn();
const fetchCreatorRecipes = vi.fn();
const fetchMyCreatorPage = vi.fn();
const setCreatorPageHidden = vi.fn();
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  fetchCreatorPage: (...args: unknown[]) => fetchCreatorPage(...args),
  fetchCreatorRecipes: (...args: unknown[]) => fetchCreatorRecipes(...args),
  fetchMyCreatorPage: (...args: unknown[]) => fetchMyCreatorPage(...args),
  setCreatorPageHidden: (...args: unknown[]) => setCreatorPageHidden(...args),
}));
vi.mock("@/lib/supabase", () => ({ supabase: { tag: "mobile-client" } }));
const sessionState = { isLinked: true };
vi.mock("@/auth/use-session", () => ({ useSession: () => sessionState }));
vi.mock("@/i18n", () => ({ useActiveLocale: () => "en" }));
const mocktails = { mocktailsOnly: false, ready: true };
vi.mock("@/mocktails/mocktails-context", () => ({ useMocktailsQuery: () => mocktails }));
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
const recipes = (count: number, from = 0): CreatorRecipe[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `r-${from + index}`,
    name: `Drink ${from + index}`,
    baseName: `Drink ${from + index}`,
    imageUrl: null,
    alcoholicStatus: "alcoholic",
    ratingAverage: null,
    ratingCount: 0,
    createdAt: "2026-02-01T00:00:00.000Z",
  }));
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

let queryClient: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: queryClient }, children);

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  [fetchCreatorPage, fetchCreatorRecipes, fetchMyCreatorPage, setCreatorPageHidden, track].forEach(
    (mock) => mock.mockReset(),
  );
  sessionState.isLinked = true;
  mocktails.mocktailsOnly = false;
  mocktails.ready = true;
});

afterEach(() => {
  cleanup();
  queryClient.clear();
});

describe("useCreatorPage", () => {
  it("reads not found as null data, not an error (AC-5)", async () => {
    fetchCreatorPage.mockResolvedValue({ ok: false, error: "not_found" });

    const { result } = renderHook(() => useCreatorPage(PUBLIC_ID, { filtered: false }), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });

  it("keeps a failed load as an error with its kind (AC-18)", async () => {
    fetchCreatorPage.mockResolvedValue({ ok: false, error: "unknown" });

    const { result } = renderHook(() => useCreatorPage(PUBLIC_ID, { filtered: false }), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(CreatorLoadError);
  });

  it("waits for the mocktails mode before loading the filtered header (AC-10)", async () => {
    mocktails.ready = false;

    renderHook(() => useCreatorPage(PUBLIC_ID, { filtered: true }), { wrapper });
    await settle();

    expect(fetchCreatorPage).not.toHaveBeenCalled();
  });

  it("filters the header only when asked and the mode is on (AC-10)", async () => {
    mocktails.mocktailsOnly = true;
    fetchCreatorPage.mockResolvedValue({ ok: true, value: PAGE });

    renderHook(() => useCreatorPage(PUBLIC_ID, { filtered: true }), { wrapper });
    renderHook(() => useCreatorPage(PUBLIC_ID, { filtered: false }), { wrapper });

    await waitFor(() => expect(fetchCreatorPage).toHaveBeenCalledTimes(2));
    expect(fetchCreatorPage.mock.calls.map((call) => call[2]).sort()).toEqual([false, true]);
  });
});

describe("useCreatorRecipes (AC-2, AC-10)", () => {
  it("pages at the next offset after a full page, then hides Load more", async () => {
    fetchCreatorRecipes
      .mockResolvedValueOnce({ ok: true, value: recipes(CREATOR_RECIPES_PAGE_SIZE) })
      .mockResolvedValueOnce({ ok: true, value: recipes(1, CREATOR_RECIPES_PAGE_SIZE) });
    const { result } = renderHook(() => useCreatorRecipes(PUBLIC_ID, true), { wrapper });
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));

    await act(() => result.current.fetchNextPage());

    expect(fetchCreatorRecipes).toHaveBeenLastCalledWith(
      { tag: "mobile-client" },
      {
        publicId: PUBLIC_ID,
        locale: "en",
        offset: CREATOR_RECIPES_PAGE_SIZE,
        mocktailsOnly: false,
      },
    );
    await waitFor(() => expect(result.current.hasNextPage).toBe(false));
  });

  it("sends the mocktails mode with the list and echoes it back", async () => {
    mocktails.mocktailsOnly = true;
    fetchCreatorRecipes.mockResolvedValue({ ok: true, value: recipes(2) });

    const { result } = renderHook(() => useCreatorRecipes(PUBLIC_ID, true), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchCreatorRecipes.mock.calls[0]?.[1]).toMatchObject({ mocktailsOnly: true });
    expect(result.current.mocktailsOnly).toBe(true);
  });

  it("sends no request until the mocktails mode is known", async () => {
    mocktails.ready = false;

    renderHook(() => useCreatorRecipes(PUBLIC_ID, true), { wrapper });
    await settle();

    expect(fetchCreatorRecipes).not.toHaveBeenCalled();
  });
});

describe("useMyCreatorPage (AC-7)", () => {
  it("sends no request for a guest", async () => {
    sessionState.isLinked = false;

    renderHook(() => useMyCreatorPage(), { wrapper });
    await settle();

    expect(fetchMyCreatorPage).not.toHaveBeenCalled();
  });
});

describe("useSetCreatorPageHidden (AC-5, AC-17, AC-18)", () => {
  it("saves, keeps the new value, and tracks only the hidden flag", async () => {
    queryClient.setQueryData(myCreatorPageQueryKey, MINE);
    setCreatorPageHidden.mockResolvedValue({ ok: true, hidden: true });
    const { result } = renderHook(() => useSetCreatorPageHidden(), { wrapper });

    await act(() => result.current.mutateAsync(true));

    expect(queryClient.getQueryData(myCreatorPageQueryKey)).toEqual({ ...MINE, hidden: true });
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

    expect(failure).toBeInstanceOf(CreatorSaveError);
    expect(queryClient.getQueryData(myCreatorPageQueryKey)).toEqual(MINE);
    expect(track).not.toHaveBeenCalled();
  });

  it("refetches the creator queries and the recipe details once it settles", async () => {
    queryClient.setQueryData(myCreatorPageQueryKey, MINE);
    queryClient.setQueryData(creatorPageQueryKey(PUBLIC_ID, false), PAGE);
    queryClient.setQueryData(["recipes", "detail", "rec-1"], { id: "rec-1" });
    queryClient.setQueryData(["recipes", "search"], []);
    setCreatorPageHidden.mockResolvedValue({ ok: true, hidden: true });
    const { result } = renderHook(() => useSetCreatorPageHidden(), { wrapper });

    await act(() => result.current.mutateAsync(true));

    const stale = (key: readonly unknown[]) => queryClient.getQueryState(key)?.isInvalidated;
    expect(stale(creatorPageQueryKey(PUBLIC_ID, false))).toBe(true);
    expect(stale(["recipes", "detail", "rec-1"])).toBe(true);
    expect(stale(["recipes", "search"])).toBe(false);
  });
});
