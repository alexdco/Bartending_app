// Spec 0111: the composed home swap rows (AC-2 to AC-7, AC-13) and the
// analytics dedupe both apps share (AC-11).
import { describe, expect, it } from "vitest";
import {
  homeSwapRows,
  homeSwapsOpenedStep,
  homeSwapsShownStep,
  INITIAL_HOME_SWAP_ANALYTICS,
  type HomeSwapRowsInput,
} from "./homeSwapRows";
import { buildMocktailVersion } from "./mocktailVersion";
import type { HomeSwap, RecipeIngredientDetail } from "./recipes";

function swap(id: string, overrides: Partial<HomeSwap> = {}): HomeSwap {
  return {
    substituteIngredientId: id,
    name: id,
    ratio: 1,
    note: null,
    category: "citrus",
    allergens: [],
    ...overrides,
  };
}

function line(
  ingredientId: string,
  sortOrder: number,
  extra: Partial<RecipeIngredientDetail> = {},
): RecipeIngredientDetail {
  return {
    ingredientId,
    name: ingredientId,
    measure: "1 oz",
    sortOrder,
    amountValue: 1,
    amountMaxValue: null,
    amountUnit: "oz",
    category: "citrus",
    isStaple: false,
    allergens: [],
    swapsReviewed: false,
    swaps: [],
    naSwaps: [],
    abv: null,
    volumeRole: null,
    noMeasureReviewed: false,
    ...extra,
  };
}

const lime = line("lime-juice", 1, {
  swaps: [swap("lemon-juice"), swap("rum", { category: "spirit" })],
});
const gin = line("gin", 2, {
  category: "spirit",
  swaps: [swap("vodka", { category: "spirit" })],
  naSwaps: [
    {
      substituteIngredientId: "na-gin",
      name: "NA gin",
      ratio: 1,
      note: null,
      category: "other",
      allergens: [],
    },
  ],
});
const ice = line("ice", 3, { isStaple: true, swaps: [swap("crushed-ice")] });

function rows(overrides: Partial<HomeSwapRowsInput>) {
  return homeSwapRows({
    ingredients: [lime, gin, ice],
    mocktail: null,
    pantry: { items: [{ ingredientId: "lemon-juice" }], isError: false },
    alcoholFree: false,
    homeSwaps: true,
    isVersion: false,
    ...overrides,
  });
}

const summary = (input: Partial<HomeSwapRowsInput>) =>
  rows(input).map((row) => ({
    id: row.line.ingredientId,
    display: row.swapDisplay,
    swaps: row.swaps.map((picked) => `${picked.substituteIngredientId}${picked.owned ? "*" : ""}`),
  }));

describe("homeSwapRows", () => {
  it("opens lacking lines, owned swaps first and marked; staples never show (AC-2, AC-3)", () => {
    expect(summary({})).toEqual([
      { id: "lime-juice", display: "open", swaps: ["lemon-juice*", "rum"] },
      { id: "gin", display: "open", swaps: ["vodka"] },
      { id: "ice", display: "none", swaps: ["crushed-ice"] },
    ]);
  });

  it("shows nothing under a line in the pantry (AC-2)", () => {
    const pantry = { items: [{ ingredientId: "lime-juice" }], isError: false };
    expect(rows({ pantry })[0]?.swapDisplay).toBe("none");
  });

  it("drops alcoholic swaps on an alcohol free recipe (AC-3)", () => {
    expect(summary({ alcoholFree: true }).slice(0, 2)).toEqual([
      { id: "lime-juice", display: "open", swaps: ["lemon-juice*"] },
      { id: "gin", display: "none", swaps: [] },
    ]);
  });

  it("keeps the 0076 picker on alcoholic lines in mocktail mode, alcohol rule on the rest (AC-6)", () => {
    const mocktail = buildMocktailVersion({ ingredients: [lime, gin, ice], picks: {} });
    const result = summary({ mocktail });
    expect(result[0]).toEqual({ id: "lime-juice", display: "open", swaps: ["lemon-juice*"] });
    expect(result[1]?.display).toBe("mocktail_picker");
    expect(rows({ mocktail })[1]?.mocktail?.kind).toBe("swapped");
  });

  it("collapses on an empty or failed pantry, with no owned marks when failed (AC-5)", () => {
    expect(summary({ pantry: { items: [], isError: false } })[0]).toEqual({
      id: "lime-juice",
      display: "collapsed",
      swaps: ["lemon-juice", "rum"],
    });
    expect(summary({ pantry: { items: undefined, isError: true } })[0]).toEqual({
      id: "lime-juice",
      display: "collapsed",
      swaps: ["lemon-juice", "rum"],
    });
  });

  it("shows nothing while the pantry loads (AC-5)", () => {
    const loading = summary({ pantry: { items: undefined, isError: false } });
    expect(loading.every((row) => row.display === "none")).toBe(true);
  });

  it("shows nothing on version lines or copies with swaps off (AC-7)", () => {
    expect(summary({ isVersion: true }).every((row) => row.display === "none")).toBe(true);
    expect(summary({ homeSwaps: false })).toEqual([
      { id: "lime-juice", display: "none", swaps: [] },
      { id: "gin", display: "none", swaps: [] },
      { id: "ice", display: "none", swaps: [] },
    ]);
  });

  it("marks a swap that is another line of the recipe (AC-4)", () => {
    const lemonLine = line("lemon-juice", 4);
    const [first] = rows({ ingredients: [lime, lemonLine] });
    expect(first?.swaps[0]?.alreadyInDrink).toBe(true);
  });

  it("reads a cached line saved before swaps existed as no swaps (AC-13)", () => {
    const cached = { ...lime, swaps: undefined } as unknown as RecipeIngredientDetail;
    expect(rows({ ingredients: [cached] })[0]).toMatchObject({ swapDisplay: "none", swaps: [] });
  });
});

describe("home swap analytics dedupe (AC-11)", () => {
  it("sends home_swaps_shown once, with the counts frozen at the first open block", () => {
    const first = homeSwapsShownStep(INITIAL_HOME_SWAP_ANALYTICS, {
      rows: rows({}),
      mocktailMode: false,
      platform: "web",
    });
    expect(first.event?.properties).toEqual({
      lines_with_swaps: 2,
      owned_swap_lines: 1,
      mocktail_mode: false,
      platform: "web",
    });
    const again = homeSwapsShownStep(first.state, {
      rows: rows({ alcoholFree: true }),
      mocktailMode: true,
      platform: "web",
    });
    expect(again.event).toBeNull();
    expect(again.state).toBe(first.state);
  });

  it("waits while no block is open, then sends", () => {
    const loading = homeSwapsShownStep(INITIAL_HOME_SWAP_ANALYTICS, {
      rows: rows({ pantry: { items: undefined, isError: false } }),
      mocktailMode: false,
      platform: "ios",
    });
    expect(loading.event).toBeNull();
    expect(loading.state.shownSent).toBe(false);
    const loaded = homeSwapsShownStep(loading.state, {
      rows: rows({}),
      mocktailMode: false,
      platform: "ios",
    });
    expect(loaded.event?.name).toBe("home_swaps_shown");
  });

  it("sends home_swaps_opened once per line key, even for the same ingredient on two lines", () => {
    const first = homeSwapsOpenedStep(INITIAL_HOME_SWAP_ANALYTICS, {
      line: lime,
      platform: "android",
    });
    expect(first.event).toEqual({
      name: "home_swaps_opened",
      properties: { ingredient_id: "lime-juice", platform: "android" },
    });
    expect(homeSwapsOpenedStep(first.state, { line: lime, platform: "android" }).event).toBeNull();
    const otherLine = homeSwapsOpenedStep(first.state, {
      line: { ...lime, sortOrder: 9 },
      platform: "android",
    });
    expect(otherLine.event?.name).toBe("home_swaps_opened");
    expect(INITIAL_HOME_SWAP_ANALYTICS.openedLineKeys.size).toBe(0);
  });
});
