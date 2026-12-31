// @vitest-environment jsdom
import { createElement, type ComponentType, type ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildMocktailVersion,
  type HomeSwap,
  type RecipeIngredientDetail,
} from "@bartendingapp/shared";
import en from "../../messages/en.json";
import type { IngredientListProps } from "./ingredient-list";

// Spec 0111 on the web recipe page's ingredient list: which lines get a swap
// block (AC-2, AC-5 to AC-7) and the two analytics events (AC-11). The real
// shared rules run; the pantry, shopping list, offline, and PostHog hooks
// are the mocked boundary, so a sent event is observed as a track() call.

interface PantryState {
  data?: readonly { ingredientId: string }[];
  isError: boolean;
}

const boundary = vi.hoisted(() => ({
  pantry: vi.fn<() => PantryState>(),
  track: vi.fn(),
}));

vi.mock("@/pantry/use-pantry", () => ({ usePantry: () => boundary.pantry() }));
vi.mock("@/pantry/use-pantry-mutations", () => ({
  useAddPantryItem: () => ({ mutate: vi.fn(), isError: false }),
}));
vi.mock("@/shopping-list/use-shopping-list", () => ({
  useShoppingList: () => ({ data: [] }),
}));
vi.mock("@/shopping-list/use-shopping-list-mutations", () => ({
  useAddShoppingListItem: () => ({ mutate: vi.fn(), isError: false }),
}));
vi.mock("@/offline/use-is-offline", () => ({
  useOfflineLock: () => ({ locked: false, label: undefined }),
}));
vi.mock("@/analytics/posthog-client", () => ({ track: boundary.track }));

const { IngredientList } = await import("./ingredient-list");

const IntlProvider = NextIntlClientProvider as ComponentType<{
  locale: string;
  messages: typeof en;
  timeZone: string;
  children?: ReactNode;
}>;

function swap(id: string, name: string, overrides: Partial<HomeSwap> = {}): HomeSwap {
  return {
    substituteIngredientId: id,
    name,
    ratio: 1,
    note: null,
    category: "other",
    allergens: [],
    ...overrides,
  };
}

function line(
  ingredientId: string,
  name: string,
  sortOrder: number,
  extra: Partial<RecipeIngredientDetail> = {},
): RecipeIngredientDetail {
  return {
    ingredientId,
    name,
    measure: "1 oz",
    sortOrder,
    amountValue: 1,
    amountMaxValue: null,
    amountUnit: "oz",
    category: "other",
    isStaple: false,
    allergens: [],
    swapsReviewed: false,
    swaps: [],
    naSwaps: [],
    abv: null,
    volumeRole: "liquid",
    noMeasureReviewed: false,
    ...extra,
  };
}

const gin = line("gin", "Gin", 1, {
  category: "spirit",
  swaps: [swap("vodka", "Vodka", { category: "spirit" })],
  naSwaps: [{ ...swap("na-gin", "Non alcoholic gin"), category: "other" }],
});
const simpleSyrup = line("simple-syrup", "Simple Syrup", 2, {
  swaps: [swap("sugar-syrup", "Sugar Syrup"), swap("agave-syrup", "Agave Syrup")],
});
const limeJuice = line("lime-juice", "Lime Juice", 3, {
  category: "citrus",
  swaps: [swap("lemon-juice", "Lemon Juice", { category: "citrus" })],
});
const ice = line("ice", "Ice", 4, { isStaple: true, swaps: [swap("crushed", "Crushed ice")] });
const ingredients = [gin, simpleSyrup, limeJuice, ice];

const props = (overrides: Partial<IngredientListProps> = {}): IngredientListProps => ({
  ingredients,
  mocktail: null,
  onPick: () => {},
  unit: "oz",
  onUnitChange: () => {},
  alcoholFree: false,
  ...overrides,
});

const tree = (overrides: Partial<IngredientListProps> = {}) =>
  createElement(
    IntlProvider,
    { locale: "en", messages: en, timeZone: "UTC" },
    createElement(IngredientList, props(overrides)),
  );

const pantryOf = (...ids: string[]): PantryState => ({
  data: ids.map((ingredientId) => ({ ingredientId })),
  isError: false,
});

const sent = (name: string) => boundary.track.mock.calls.filter(([event]) => event === name);
const listFor = (name: string) => screen.queryByRole("list", { name: `Swaps for ${name}` });

beforeEach(() => {
  boundary.pantry.mockReturnValue(pantryOf("sugar-syrup"));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("IngredientList home swaps", () => {
  it("opens a block under each lacking line, never under a staple or an owned line (AC-2)", () => {
    boundary.pantry.mockReturnValue(pantryOf("sugar-syrup", "lime-juice"));
    render(tree());
    expect(listFor("Simple Syrup")).toBeTruthy();
    expect(listFor("Gin")).toBeTruthy();
    expect(listFor("Lime Juice")).toBeNull();
    expect(listFor("Ice")).toBeNull();
    expect(screen.getAllByText("You could use instead")).toHaveLength(2);
  });

  it("shows nothing while the pantry loads, so the recipe never waits on it (AC-5)", () => {
    boundary.pantry.mockReturnValue({ data: undefined, isError: false });
    render(tree());
    expect(screen.getByText("1 oz Simple Syrup")).toBeTruthy();
    expect(screen.queryByText("You could use instead")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Swaps \(/ })).toBeNull();
  });

  it("shows a closed toggle per line with an empty pantry (AC-5)", () => {
    boundary.pantry.mockReturnValue(pantryOf());
    render(tree());
    expect(screen.getByRole("button", { name: "Swaps (2), Simple Syrup" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Swaps (1), Lime Juice" })).toBeTruthy();
    expect(screen.queryByText("You could use instead")).toBeNull();
  });

  it("drops alcoholic swaps on an alcohol free recipe (AC-3)", () => {
    render(tree({ alcoholFree: true }));
    expect(listFor("Gin")).toBeNull();
    expect(listFor("Simple Syrup")).toBeTruthy();
  });

  it("keeps the picker on alcoholic lines in mocktail mode (AC-6)", () => {
    const mocktail = buildMocktailVersion({ ingredients, picks: {} });
    render(tree({ mocktail }));
    expect(listFor("Gin")).toBeNull();
    expect(listFor("Non alcoholic gin")).toBeNull();
    expect(listFor("Simple Syrup")).toBeTruthy();
  });

  it("shows no swaps on version lines or a copy with swaps off (AC-7)", () => {
    const { unmount } = render(tree({ versionMarks: ["same", "same", "same", "same"] }));
    expect(screen.queryByText("You could use instead")).toBeNull();
    unmount();
    render(tree({ homeSwaps: false }));
    expect(screen.queryByText("You could use instead")).toBeNull();
  });

  it("leaves the line's name, amount, and pantry buttons as they were (AC-7)", () => {
    render(tree());
    expect(screen.getByText("1 oz Simple Syrup")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Add to pantry" }).length).toBeGreaterThan(0);
  });
});

describe("IngredientList analytics (AC-11)", () => {
  it("sends home_swaps_shown once with the counts at the first open block", () => {
    render(tree());
    expect(sent("home_swaps_shown")).toEqual([
      [
        "home_swaps_shown",
        { lines_with_swaps: 3, owned_swap_lines: 1, mocktail_mode: false, platform: "web" },
      ],
    ]);
  });

  it("never sends it again on a unit toggle, mocktail toggle, or pantry change", () => {
    const { rerender } = render(tree());
    rerender(tree({ unit: "ml" }));
    rerender(tree({ mocktail: buildMocktailVersion({ ingredients, picks: {} }) }));
    boundary.pantry.mockReturnValue(pantryOf("sugar-syrup", "lemon-juice"));
    rerender(tree());
    expect(sent("home_swaps_shown")).toHaveLength(1);
  });

  it("waits for the first open block, then sends", () => {
    boundary.pantry.mockReturnValue({ data: undefined, isError: false });
    const { rerender } = render(tree());
    expect(sent("home_swaps_shown")).toHaveLength(0);
    boundary.pantry.mockReturnValue(pantryOf());
    rerender(tree());
    expect(sent("home_swaps_shown")).toHaveLength(0);
    boundary.pantry.mockReturnValue(pantryOf("sugar-syrup"));
    rerender(tree());
    expect(sent("home_swaps_shown")).toHaveLength(1);
  });

  it("sends home_swaps_opened once per line, however often it is reopened", async () => {
    const user = userEvent.setup();
    boundary.pantry.mockReturnValue(pantryOf());
    render(tree());
    const syrup = screen.getByRole("button", { name: "Swaps (2), Simple Syrup" });
    await user.click(syrup);
    await user.click(syrup);
    await user.click(syrup);
    await user.click(screen.getByRole("button", { name: "Swaps (1), Lime Juice" }));
    expect(sent("home_swaps_opened")).toEqual([
      ["home_swaps_opened", { ingredient_id: "simple-syrup", platform: "web" }],
      ["home_swaps_opened", { ingredient_id: "lime-juice", platform: "web" }],
    ]);
  });

  it("sends nothing for a copy with swaps off", () => {
    render(tree({ homeSwaps: false }));
    expect(boundary.track).not.toHaveBeenCalled();
  });
});

// Spec 0021 on the same list: the oz / ml / cl toggle and what each line reads.
describe("IngredientList unit toggle (spec 0021)", () => {
  const tequila = line("tequila", "Tequila", 1, {
    measure: "1 1/2 oz",
    amountValue: 1.5,
    amountUnit: "oz",
  });
  const cointreau = line("cointreau", "Cointreau", 2, {
    measure: "30 ml",
    amountValue: 30,
    amountUnit: "ml",
  });
  const bitters = line("bitters", "Bitters", 3, {
    measure: "2 Dashes",
    amountValue: 2,
    amountUnit: "dash",
  });
  const salt = line("salt", "Salt", 4, {
    measure: "a pinch",
    amountValue: null,
    amountUnit: null,
  });
  const margarita = [tequila, cointreau, bitters, salt];
  const toggle = () => screen.queryByRole("group", { name: "Unit" });
  const lineText = (name: string) =>
    screen.getAllByRole("listitem").find((item) => item.textContent?.includes(name))?.textContent;

  it("shows one oz, ml, cl toggle when a line can convert (covers: AC-1)", () => {
    render(tree({ ingredients: margarita }));

    const group = toggle();
    expect(group).not.toBeNull();
    expect(screen.getAllByRole("group", { name: "Unit" })).toHaveLength(1);
    expect(
      ["oz", "ml", "cl"].map((unit) => screen.getByRole("button", { name: unit })),
    ).toHaveLength(3);
  });

  it("marks only the selected unit as pressed", () => {
    render(tree({ ingredients: margarita, unit: "ml" }));

    const pressed = (name: string) =>
      screen.getByRole("button", { name }).getAttribute("aria-pressed");

    expect(["oz", "ml", "cl"].map(pressed)).toEqual(["false", "true", "false"]);
  });

  it("asks for the unit a reader clicks (covers: AC-1)", async () => {
    const onUnitChange = vi.fn();
    const user = userEvent.setup();
    render(tree({ ingredients: margarita, onUnitChange }));

    await user.click(screen.getByRole("button", { name: "cl" }));

    expect(onUnitChange).toHaveBeenCalledWith("cl");
  });

  it("can be switched from the keyboard", async () => {
    const onUnitChange = vi.fn();
    const user = userEvent.setup();
    render(tree({ ingredients: margarita, onUnitChange }));

    screen.getByRole("button", { name: "ml" }).focus();
    await user.keyboard("{Enter}");

    expect(onUnitChange).toHaveBeenCalledWith("ml");
  });

  it("shows every convertible line in ml, rounded to a tenth (covers: AC-1, AC-2)", () => {
    render(tree({ ingredients: margarita, unit: "ml" }));

    expect(lineText("Tequila")).toContain("44.4 ml Tequila");
    expect(lineText("Cointreau")).toContain("30 ml Cointreau");
  });

  it("shows every convertible line in cl (covers: AC-1, AC-2)", () => {
    render(tree({ ingredients: margarita, unit: "cl" }));

    expect(lineText("Tequila")).toContain("4.4 cl Tequila");
    expect(lineText("Cointreau")).toContain("3 cl Cointreau");
  });

  it("shows an oz line's own measure text in oz (covers: AC-2)", () => {
    render(tree({ ingredients: margarita, unit: "oz" }));

    expect(lineText("Tequila")).toContain("1 1/2 oz Tequila");
    expect(lineText("Cointreau")).toContain("1 oz Cointreau");
  });

  it("never changes a dash or unparsed line, whatever the unit (covers: AC-3)", () => {
    const shown = (["oz", "ml", "cl"] as const).map((unit) => {
      const { unmount } = render(tree({ ingredients: margarita, unit }));
      const texts = [lineText("Bitters"), lineText("Salt")];
      unmount();
      return texts;
    });

    for (const [bittersText, saltText] of shown) {
      expect(bittersText).toContain("2 Dashes Bitters");
      expect(saltText).toContain("a pinch Salt");
    }
  });

  it("shows no toggle when no line can convert (covers: AC-1, AC-3)", () => {
    render(tree({ ingredients: [bitters, salt] }));

    expect(toggle()).toBeNull();
    expect(lineText("Bitters")).toContain("2 Dashes Bitters");
  });
});
