// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
// @ts-expect-error mobile ships react-dom without @types/react-dom; Root is typed below.
import { createRoot as untypedCreateRoot } from "react-dom/client";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  parseGuidedParams,
  type RecipeDetail,
  type RecipeIngredientDetail,
  type RecipeVersionDetail,
} from "@bartendingapp/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0114 AC-3, AC-8: which recipe guided mode runs on while offline. The
// Supabase reads are the mocked boundary; the query cache, onlineManager and
// the shared load rules are real.

const net = vi.hoisted(() => ({
  detail: vi.fn<(id: string) => Promise<unknown>>(),
  version: vi.fn<(id: string) => Promise<unknown>>(),
}));
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  fetchRecipeDetail: (_client: unknown, id: string) => net.detail(id),
  fetchRecipeVersion: (_client: unknown, id: string) => net.version(id),
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/i18n", () => ({ useActiveLocale: () => "en" }));
vi.mock("@/auth/use-session", () => ({
  useSession: () => ({ session: {}, isLinked: false, isLoading: false }),
}));
vi.mock("@/mocktails/mocktails-context", () => ({
  useMocktailsOnly: () => false,
  useMocktailsQuery: () => ({ mocktailsOnly: false, ready: true }),
}));
vi.mock("@/analytics/posthog-client", () => ({ track: vi.fn() }));
vi.mock("@/submissions/use-submissions", () => ({ useMyRecipeSubmission: vi.fn() }));

const { useGuidedRecipe } = await import("./use-guided-recipe");
type Load = ReturnType<typeof useGuidedRecipe>;

interface Root {
  render(node: ReactNode): void;
  unmount(): void;
}
const createRoot = untypedCreateRoot as (container: Element) => Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];

let queryClient: QueryClient;
function renderGuided(params: ReturnType<typeof parseGuidedParams>) {
  const result = { current: undefined as unknown as Load };
  const Probe = () => {
    result.current = useGuidedRecipe("r1", params);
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
const goOffline = () =>
  act(async () => {
    onlineManager.setOnline(false);
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
const versionIdOf = (load: Load) => (load.status === "ready" ? load.source.versionId : undefined);
const nameOf = (load: Load) => (load.status === "ready" ? load.name : undefined);

function ingredient(sortOrder: number): RecipeIngredientDetail {
  return {
    ingredientId: `i${sortOrder}`,
    name: `Ingredient ${sortOrder}`,
    measure: "1 oz",
    sortOrder,
    amountValue: 1,
    amountMaxValue: null,
    amountUnit: "oz",
    category: "spirit",
    isStaple: false,
    allergens: [],
    swapsReviewed: false,
    swaps: [],
    naSwaps: [],
    abv: null,
    volumeRole: null,
    noMeasureReviewed: false,
  };
}
const negroni = {
  id: "r1",
  name: "Negroni",
  instructions: "Stir with ice.\nStrain into a rocks glass.",
  method: "stir",
  straining: "Strain",
  glass: "Rocks",
  mocktailSafe: false,
  ingredients: [ingredient(0), ingredient(1)],
} as unknown as RecipeDetail;
const VERSION_ID = "11111111-1111-4111-8111-111111111111";
const myVersion = {
  id: VERSION_ID,
  name: "My Negroni",
  instructions: "Stir it long.\nStrain it over a big cube.\nExpress an orange peel.",
  recipeId: "r1",
  originalVisible: true,
  lines: [{ ...ingredient(3), storedName: "Gin", ingredientId: null }],
} as unknown as RecipeVersionDetail;

beforeEach(() => {
  onlineManager.setOnline(true);
  net.detail.mockReset().mockResolvedValue(negroni);
  net.version.mockReset().mockResolvedValue(myVersion);
  queryClient = new QueryClient({
    defaultOptions: { queries: { networkMode: "always", retry: false } },
  });
});

afterEach(() => {
  roots.splice(0).forEach((root) => act(() => root.unmount()));
  queryClient.clear();
  onlineManager.setOnline(true);
});

describe("useGuidedRecipe offline", () => {
  it("keeps a running version session on the version when the signal drops (AC-3)", async () => {
    const load = renderGuided(parseGuidedParams({ version: VERSION_ID }));
    await waitFor(() => expect(nameOf(load.current)).toBe("My Negroni"));

    await goOffline();

    expect(nameOf(load.current)).toBe("My Negroni");
    expect(versionIdOf(load.current)).toBe(VERSION_ID);
  });

  it("opens the base recipe offline when the version was never loaded (AC-8)", async () => {
    queryClient.setQueryData(["recipes", "detail", "r1", "en"], negroni);
    onlineManager.setOnline(false);
    net.version.mockRejectedValue(new TypeError("Network request failed"));

    const load = renderGuided(parseGuidedParams({ version: VERSION_ID }));

    await waitFor(() => expect(nameOf(load.current)).toBe("Negroni"));
    expect(versionIdOf(load.current)).toBeNull();
  });

  it("opens the saved base recipe offline with no version asked for (AC-3)", async () => {
    queryClient.setQueryData(["recipes", "detail", "r1", "en"], negroni);
    onlineManager.setOnline(false);

    const load = renderGuided(parseGuidedParams({}));

    await waitFor(() => expect(nameOf(load.current)).toBe("Negroni"));
  });

  it("shows Not available offline with no saved copy (AC-10)", async () => {
    onlineManager.setOnline(false);
    net.detail.mockRejectedValue(new TypeError("Network request failed"));

    const load = renderGuided(parseGuidedParams({}));

    await waitFor(() => expect(load.current.status).toBe("unavailable_offline"));
  });
});
