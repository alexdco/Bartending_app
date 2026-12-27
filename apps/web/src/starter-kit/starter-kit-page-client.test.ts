// @vitest-environment jsdom
import { createElement, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PriceTier, StarterKitCatalog, StarterKitRecipe } from "@bartendingapp/shared";
import en from "../../messages/en.json";

// Spec 0107: the price range choice on the web starter kit page. The shared
// kit logic, next-intl, and the English messages are real; the data hooks,
// the router, and analytics are the mocked boundary. The URL lives in a small
// store, so router.replace re-renders the page the way a navigation would.

const PATHNAME = "/starter-kit";
let search = new URLSearchParams();
const listeners = new Set<() => void>();
const urlStore = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  snapshot: () => search,
  navigate: (url: string) => {
    search = new URLSearchParams(url.includes("?") ? url.slice(url.indexOf("?") + 1) : "");
    listeners.forEach((listener) => listener());
  },
};
const replace = vi.fn((url: string) => urlStore.navigate(url));

vi.mock("next/navigation", () => ({
  useSearchParams: () => useSyncExternalStore(urlStore.subscribe, urlStore.snapshot),
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...rest }, children),
  usePathname: () => PATHNAME,
  useRouter: () => ({ replace, push: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/components/back-button", () => ({ BackButton: () => null }));
vi.mock("@/analytics/posthog-client", () => ({ track: vi.fn() }));
vi.mock("@/auth/use-session", () => ({ useSession: () => ({ session: { user: { id: "u1" } } }) }));
const mocktails = { mocktailsOnly: false, ready: true };
vi.mock("@/mocktails/use-mocktails-query", () => ({ useMocktailsQuery: () => mocktails }));
vi.mock("@/pantry/use-pantry", () => ({
  usePantry: () => ({ data: [], isError: false, refetch: vi.fn() }),
}));
vi.mock("@/shopping-list/use-shopping-list", () => ({
  useShoppingList: () => ({ data: [], isPending: false, isError: false }),
}));
const mutateAsync = vi.fn();
vi.mock("./use-add-starter-kit-items", () => ({
  useAddStarterKitItems: () => ({ mutateAsync }),
}));
vi.mock("./use-guest-session-failure", () => ({
  useGuestSessionFailure: () => ({ failed: false, retry: vi.fn() }),
}));
let catalog: StarterKitCatalog;
vi.mock("./use-starter-kit-catalog", () => ({
  useStarterKitCatalog: () => ({ data: catalog, isError: false, refetch: vi.fn() }),
}));

const { track } = await import("@/analytics/posthog-client");
const { StarterKitPageClient } = await import("./starter-kit-page-client");

// --- fixtures ---------------------------------------------------------------

const recipe = (id: string, ingredientIds: readonly string[], fame: number): StarterKitRecipe => ({
  id,
  name: id,
  baseName: id,
  fameScore: fame,
  ingredientIds,
});

const catalogOf = (
  recipes: readonly StarterKitRecipe[],
  tiers: Readonly<Record<string, PriceTier | null>>,
): StarterKitCatalog => ({
  recipes,
  ingredients: [...new Set(recipes.flatMap((r) => r.ingredientIds))].map((id) => ({
    id,
    name: id,
    baseName: id,
    priceTier: tiers[id] ?? null,
  })),
});

/** Two budget, three mid, two premium, and one unpriced bottle. */
const MIXED = catalogOf(
  [
    recipe("screwdriver", ["vodka"], 10),
    recipe("daiquiri", ["rum"], 70),
    recipe("mojito", ["rum"], 60),
    recipe("martini", ["gin", "vermouth"], 90),
    recipe("margarita", ["tequila"], 85),
    recipe("sidecar", ["cognac"], 95),
    recipe("last-word", ["gin", "chartreuse"], 80),
    recipe("odd", ["mystery"], 99),
  ],
  {
    vodka: "budget",
    rum: "budget",
    gin: "mid",
    vermouth: "mid",
    tequila: "mid",
    cognac: "premium",
    chartreuse: "premium",
  },
);

/** Two drinks, each one bottle: the whole catalog is covered after two rows. */
const SMALL = catalogOf([recipe("screwdriver", ["vodka"], 10), recipe("daiquiri", ["rum"], 70)], {
  vodka: "budget",
  rum: "budget",
});

/** No budget bottle at all: Budget only leaves no rows. */
const NO_BUDGET = catalogOf(
  [recipe("martini", ["gin", "vermouth"], 90), recipe("sidecar", ["cognac"], 95)],
  { gin: "mid", vermouth: "mid", cognac: "premium" },
);

// --- helpers ----------------------------------------------------------------

function renderPage(query: string, kitCatalog: StarterKitCatalog = MIXED) {
  catalog = kitCatalog;
  search = new URLSearchParams(query);
  const user = userEvent.setup();
  render(
    createElement(
      NextIntlClientProvider,
      { locale: "en", messages: en } as ComponentProps<typeof NextIntlClientProvider>,
      createElement(StarterKitPageClient),
    ),
  );
  return user;
}

const choice = () => screen.getByRole("group", { name: "Price range" });
const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });
const rowFor = (name: string) => screen.getByText(name, { exact: true }).closest("li")!;
const trackedNamed = (name: string) =>
  vi
    .mocked(track)
    .mock.calls.filter(([event]) => event === name)
    .map(([, properties]) => properties);
const announcement = () =>
  screen.getAllByRole("status").find((node) => node.tagName !== "SPAN")?.textContent ?? "";

beforeEach(() => {
  vi.mocked(track).mockClear();
  replace.mockClear();
  mutateAsync.mockReset();
  mutateAsync.mockResolvedValue(undefined);
  mocktails.mocktailsOnly = false;
});

afterEach(() => {
  cleanup();
});

// --- tests ------------------------------------------------------------------

describe("StarterKitPageClient price range choice", () => {
  it("shows a Price range radio group defaulting to Any price (AC-6, AC-17)", () => {
    renderPage("");

    expect(within(choice()).getAllByRole("radio")).toHaveLength(3);
    expect(radio("Any price").checked).toBe(true);
    expect(radio("Up to mid range").checked).toBe(false);
    expect(radio("Budget only").checked).toBe(false);
  });

  it("checks the choice the budget param names (AC-6)", () => {
    renderPage("budget=mid");

    expect(radio("Up to mid range").checked).toBe(true);
  });

  it("treats an unknown budget param as Any price (AC-6)", () => {
    renderPage("budget=cheap");

    expect(radio("Any price").checked).toBe(true);
  });

  it("puts the choice in the URL and keeps the size param (AC-6)", async () => {
    const user = renderPage("size=4");

    await user.click(radio("Budget only"));

    expect(replace).toHaveBeenCalledWith(`${PATHNAME}?size=4&budget=budget`, { scroll: false });
    expect(radio("Budget only").checked).toBe(true);
  });

  it("removes the budget param when Any price is chosen (AC-6)", async () => {
    const user = renderPage("budget=mid&size=4");

    await user.click(radio("Any price"));

    expect(replace).toHaveBeenCalledWith(`${PATHNAME}?size=4`, { scroll: false });
  });

  it("drops the query entirely when Any price leaves no params (AC-6)", async () => {
    const user = renderPage("budget=mid");

    await user.click(radio("Any price"));

    expect(replace).toHaveBeenCalledWith(PATHNAME, { scroll: false });
  });

  it("shows the price note with the band amounts (AC-8)", () => {
    renderPage("");

    expect(
      screen.getByText(
        "Price ranges are rough guides for a typical bottle in the US: budget under $20, mid range $20 to $40, premium above $40.",
      ),
    ).toBeTruthy();
  });

  it("only lists bottles at or under the cap (AC-9)", () => {
    renderPage("budget=budget");

    expect(screen.getByText("rum")).toBeTruthy();
    expect(screen.getByText("vodka")).toBeTruthy();
    expect(screen.queryByText("gin")).toBeNull();
    expect(screen.queryByText("cognac")).toBeNull();
  });
});

describe("StarterKitPageClient tier words", () => {
  it("labels each row with its tier word (AC-7)", () => {
    renderPage("size=12");

    expect(within(rowFor("rum")).getByText("Budget")).toBeTruthy();
    expect(within(rowFor("tequila")).getByText("Mid range")).toBeTruthy();
    expect(within(rowFor("cognac")).getByText("Premium")).toBeTruthy();
  });

  it("shows no tier word on an unpriced row (AC-7)", () => {
    renderPage("size=12");

    const row = rowFor("mystery");
    for (const word of ["Budget", "Mid range", "Premium"]) {
      expect(within(row).queryByText(word, { exact: true })).toBeNull();
    }
  });
});

describe("StarterKitPageClient early end", () => {
  it("explains a cap that ran out and offers mid range (AC-12)", () => {
    renderPage("budget=budget");

    expect(screen.getByText("No more bottles in this price range add drinks.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show mid range too" })).toBeTruthy();
  });

  it("offers any price when the mid range cap runs out (AC-12)", () => {
    renderPage("budget=mid");

    expect(screen.getByRole("button", { name: "Show any price" })).toBeTruthy();
  });

  it("raises one step, announces it, and focuses the new choice (AC-12, AC-17)", async () => {
    const user = renderPage("budget=budget");

    await user.click(screen.getByRole("button", { name: "Show mid range too" }));

    expect(replace).toHaveBeenCalledWith(`${PATHNAME}?budget=mid`, { scroll: false });
    expect(radio("Up to mid range").checked).toBe(true);
    expect(document.activeElement).toBe(radio("Up to mid range"));
    expect(announcement()).toBe("Kit updated: Up to mid range");
  });

  it("announces a press of the choice (AC-17)", async () => {
    const user = renderPage("");

    await user.click(radio("Budget only"));

    expect(announcement()).toBe("Kit updated: Budget only");
  });

  it("hides the list and Add all when the cap leaves no rows, but keeps the note (AC-12)", () => {
    renderPage("budget=budget", NO_BUDGET);

    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add all to shopping list" })).toBeNull();
    expect(screen.getByText("No more bottles in this price range add drinks.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show mid range too" })).toBeTruthy();
  });

  it("says every drink is covered when the catalog runs out first (AC-12)", () => {
    renderPage("", SMALL);

    expect(screen.getByText("That's every drink covered.")).toBeTruthy();
    expect(screen.queryByText("No more bottles in this price range add drinks.")).toBeNull();
  });

  it("shows no early end note when the list fills the chosen size (AC-12)", () => {
    renderPage("size=3");

    expect(screen.queryByText("That's every drink covered.")).toBeNull();
    expect(screen.queryByText("No more bottles in this price range add drinks.")).toBeNull();
  });
});

describe("StarterKitPageClient mocktail mode", () => {
  it("ignores the budget param: no choice, no note, no tier words (AC-6, AC-7)", () => {
    mocktails.mocktailsOnly = true;
    renderPage("budget=budget");

    expect(screen.queryByRole("group", { name: "Price range" })).toBeNull();
    expect(screen.queryByText(/Price ranges are rough guides/)).toBeNull();
    expect(screen.queryByText("Budget", { exact: true })).toBeNull();
    expect(screen.getByText("cognac")).toBeTruthy();
  });

  it("keeps the budget param in the URL (AC-6)", () => {
    mocktails.mocktailsOnly = true;
    renderPage("budget=budget");

    expect(replace).not.toHaveBeenCalled();
    expect(search.get("budget")).toBe("budget");
  });
});

describe("StarterKitPageClient analytics", () => {
  it("sends the parsed budget on the viewed event (AC-15)", () => {
    renderPage("budget=mid");

    expect(trackedNamed("starter_kit_viewed")).toEqual([
      expect.objectContaining({ budget: "mid", mode: "bar", platform: "web" }),
    ]);
  });

  it("sends any on the viewed event in mocktail mode, whatever the param (AC-15)", () => {
    mocktails.mocktailsOnly = true;
    renderPage("budget=budget");

    expect(trackedNamed("starter_kit_viewed")).toEqual([
      expect.objectContaining({ budget: "any", mode: "mocktail" }),
    ]);
  });

  it("sends one budget changed event per control press, from the parsed choice (AC-15)", async () => {
    const user = renderPage("budget=cheap");

    await user.click(radio("Budget only"));

    expect(trackedNamed("starter_kit_budget_changed")).toEqual([
      { from_budget: "any", to_budget: "budget", source: "control", mode: "bar", platform: "web" },
    ]);
  });

  it("marks a raise button press with source raise (AC-15)", async () => {
    const user = renderPage("budget=budget");

    await user.click(screen.getByRole("button", { name: "Show mid range too" }));

    expect(trackedNamed("starter_kit_budget_changed")).toEqual([
      expect.objectContaining({ from_budget: "budget", to_budget: "mid", source: "raise" }),
    ]);
  });

  it("sends no budget changed event when the checked choice is pressed again (AC-15)", async () => {
    const user = renderPage("budget=mid");

    await user.click(radio("Up to mid range"));

    expect(trackedNamed("starter_kit_budget_changed")).toEqual([]);
    expect(replace).not.toHaveBeenCalled();
  });

  it("carries the current budget on size changed and added to list (AC-15)", async () => {
    const user = renderPage("budget=mid&size=3");

    await user.click(screen.getByRole("button", { name: "More bottles" }));
    await user.click(within(rowFor("rum")).getByRole("button", { name: "Add to shopping list" }));

    expect(trackedNamed("starter_kit_size_changed")).toEqual([
      expect.objectContaining({ budget: "mid" }),
    ]);
    expect(trackedNamed("starter_kit_added_to_list")).toEqual([
      expect.objectContaining({ scope: "one", budget: "mid" }),
    ]);
  });
});
