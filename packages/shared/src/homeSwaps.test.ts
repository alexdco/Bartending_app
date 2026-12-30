// Spec 0111: the home swap selection, display state, and payload mapping.
import { describe, expect, it } from "vitest";
import { buildHomeSwapsOpenedEvent, homeSwapsShownEventFor } from "./analytics";
import { toHomeSwaps, type HomeSwap } from "./recipes";
import {
  homeSwapDisplay,
  homeSwapPantryState,
  pickHomeSwaps,
  type HomeSwapDisplayInput,
  type PickHomeSwapsInput,
} from "./substitutes";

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

function pick(overrides: Partial<PickHomeSwapsInput>) {
  return pickHomeSwaps({
    swaps: [],
    ownedIds: new Set<string>(),
    recipeIngredientIds: [],
    excludeAlcoholic: false,
    originalAllergens: [],
    ...overrides,
  });
}

describe("toHomeSwaps (AC-1, AC-13)", () => {
  it("maps a well formed row", () => {
    expect(
      toHomeSwaps([
        {
          substitute_ingredient_id: "lemon",
          name: "Zumo de limón",
          ratio: "1.00",
          note: "Brighter",
          category: "citrus",
          allergens: ["sulfites"],
        },
      ]),
    ).toEqual([
      {
        substituteIngredientId: "lemon",
        name: "Zumo de limón",
        ratio: 1,
        note: "Brighter",
        category: "citrus",
        allergens: ["sulfites"],
      },
    ]);
  });

  it("keeps alcoholic swaps and maps an unknown category to null", () => {
    const [rum, odd] = toHomeSwaps([
      { substitute_ingredient_id: "rum", name: "Rum", ratio: 1, category: "spirit" },
      { substitute_ingredient_id: "odd", name: "Odd", ratio: 1, category: "mystery" },
    ]);
    expect(rum?.category).toBe("spirit");
    expect(odd?.category).toBeNull();
    expect(odd?.allergens).toBeNull();
  });

  it("fails closed on a missing field, a non array, or a bad row", () => {
    expect(toHomeSwaps(undefined)).toEqual([]);
    expect(toHomeSwaps({})).toEqual([]);
    expect(
      toHomeSwaps([
        null,
        "x",
        { name: "No id", ratio: 1 },
        { substitute_ingredient_id: "a", name: "Zero", ratio: 0 },
        { substitute_ingredient_id: "b", name: "NaN", ratio: "abc" },
      ]),
    ).toEqual([]);
  });

  it("keeps at most 5 rows", () => {
    const rows = ["a", "b", "c", "d", "e", "f"].map((id) => ({
      substitute_ingredient_id: id,
      name: id,
      ratio: 1,
      category: "citrus",
    }));
    expect(toHomeSwaps(rows).map((row) => row.substituteIngredientId)).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
    ]);
  });
});

describe("pickHomeSwaps (AC-2 to AC-4)", () => {
  it("lists owned swaps first in rank order, then the rest, capped at 3", () => {
    const picked = pick({
      swaps: [swap("a"), swap("b"), swap("c"), swap("d"), swap("e")],
      ownedIds: new Set(["d", "b"]),
    });
    expect(picked.map((p) => [p.substituteIngredientId, p.owned])).toEqual([
      ["b", true],
      ["d", true],
      ["a", false],
    ]);
  });

  it("marks nothing owned when the pantry is unknown", () => {
    const picked = pick({ swaps: [swap("a"), swap("b")], ownedIds: null });
    expect(picked.map((p) => p.owned)).toEqual([false, false]);
  });

  it("drops spirit, liqueur, wine and beer, and unclassified swaps under the alcohol rule", () => {
    const swaps = [
      swap("rum", { category: "spirit" }),
      swap("triple", { category: "liqueur" }),
      swap("unknown", { category: null }),
      swap("wine", { category: "wine_beer" }),
      swap("lemon"),
    ];
    expect(pick({ swaps, excludeAlcoholic: true }).map((p) => p.substituteIngredientId)).toEqual([
      "lemon",
    ]);
    expect(pick({ swaps, excludeAlcoholic: false })).toHaveLength(3);
  });

  it("labels added allergens, unknown allergens, and swaps already in the drink", () => {
    const picked = pick({
      swaps: [
        swap("orgeat", { allergens: ["tree_nuts", "sulfites"] }),
        swap("mystery", { allergens: null }),
      ],
      originalAllergens: ["sulfites"],
      recipeIngredientIds: ["mystery"],
    });
    expect(picked[0]).toMatchObject({
      addedAllergens: ["tree_nuts"],
      allergensUnknown: false,
      alreadyInDrink: false,
    });
    expect(picked[1]).toMatchObject({
      addedAllergens: [],
      allergensUnknown: true,
      alreadyInDrink: true,
    });
  });

  it("returns nothing for a reviewed ingredient with no swaps", () => {
    expect(pick({ swaps: [] })).toEqual([]);
  });
});

describe("homeSwapDisplay (Feature design table)", () => {
  const base: HomeSwapDisplayInput = {
    isStaple: false,
    isVersionLine: false,
    mocktailAlcoholicLine: false,
    displayableCount: 2,
    pantryState: "loaded",
    inPantry: false,
  };

  it("opens the block on a lacking line", () => {
    expect(homeSwapDisplay(base)).toBe("open");
  });

  it("shows nothing for an owned line", () => {
    expect(homeSwapDisplay({ ...base, inPantry: true })).toBe("none");
  });

  it("shows nothing for staples and version lines, even with swaps", () => {
    expect(homeSwapDisplay({ ...base, isStaple: true })).toBe("none");
    expect(homeSwapDisplay({ ...base, isVersionLine: true })).toBe("none");
  });

  it("lets the mocktail picker win an alcoholic line", () => {
    expect(homeSwapDisplay({ ...base, mocktailAlcoholicLine: true, pantryState: "empty" })).toBe(
      "mocktail_picker",
    );
  });

  it("shows nothing with no displayable swaps", () => {
    expect(homeSwapDisplay({ ...base, displayableCount: 0, pantryState: "empty" })).toBe("none");
  });

  it("shows nothing while the pantry loads", () => {
    expect(homeSwapDisplay({ ...base, pantryState: "loading" })).toBe("none");
  });

  it("collapses on an empty or failed pantry", () => {
    expect(homeSwapDisplay({ ...base, pantryState: "empty" })).toBe("collapsed");
    expect(homeSwapDisplay({ ...base, pantryState: "failed" })).toBe("collapsed");
  });
});

describe("homeSwapPantryState (AC-5)", () => {
  it("maps the query states", () => {
    expect(homeSwapPantryState({ items: undefined, isError: false })).toBe("loading");
    expect(homeSwapPantryState({ items: undefined, isError: true })).toBe("failed");
    expect(homeSwapPantryState({ items: [], isError: false })).toBe("empty");
    expect(homeSwapPantryState({ items: [1, 2], isError: false })).toBe("loaded");
  });

  it("keeps loaded items when a refetch fails", () => {
    expect(homeSwapPantryState({ items: [1], isError: true })).toBe("loaded");
  });
});

describe("home swap analytics (AC-11)", () => {
  it("counts open lines and lines with an owned swap", () => {
    expect(
      homeSwapsShownEventFor({
        lines: [
          { display: "open", picked: [{ owned: true }, { owned: false }] },
          { display: "open", picked: [{ owned: false }] },
          { display: "collapsed", picked: [{ owned: false }] },
          { display: "none", picked: [] },
        ],
        mocktailMode: false,
        platform: "web",
      }),
    ).toEqual({
      name: "home_swaps_shown",
      properties: {
        lines_with_swaps: 2,
        owned_swap_lines: 1,
        mocktail_mode: false,
        platform: "web",
      },
    });
  });

  it("sends nothing until an open block renders", () => {
    expect(
      homeSwapsShownEventFor({
        lines: [{ display: "collapsed", picked: [{ owned: false }] }],
        mocktailMode: true,
        platform: "ios",
      }),
    ).toBeNull();
  });

  it("builds home_swaps_opened with only the ingredient and platform", () => {
    expect(buildHomeSwapsOpenedEvent({ ingredientId: "lime", platform: "android" })).toEqual({
      name: "home_swaps_opened",
      properties: { ingredient_id: "lime", platform: "android" },
    });
  });
});
