import { describe, expect, it } from "vitest";
import {
  buildRecipePairingSystemPrompt as sharedSystemPrompt,
  describeRecipeForPairing as sharedDescribe,
  recipeIngredientLines as sharedIngredientLines,
  validateRecipePairingProposals,
} from "../../../packages/shared/src/foodPairingSeed";
import {
  FOOD_GROUPS as SHARED_FOOD_GROUPS,
  PAIRING_COUNTS as SHARED_PAIRING_COUNTS,
} from "../../../packages/shared/src/foodPairings";
import {
  buildRecipePairingSystemPrompt,
  checkRecipePicks,
  describeRecipeForPairing,
  FOOD_GROUPS,
  orderFoods,
  PAIRING_COUNTS,
  recipeIngredientLines,
  runCounts,
  sameIdSet,
  type PairingPromptFood,
} from "./pairing-checks";

// covers: spec 0085 AC-13 (drift), AC-14 (per recipe check, counts).

const FOODS: readonly PairingPromptFood[] = [
  { id: "salted_nuts", name: "Salted nuts", foodGroup: "snack" },
  { id: "aged_cheddar", name: "Aged cheddar", foodGroup: "cheese" },
  { id: "oysters", name: "Oysters", foodGroup: "seafood" },
  { id: "dark_chocolate", name: "Dark chocolate", foodGroup: "dessert" },
];
const FOOD_IDS = new Set(FOODS.map((f) => f.id));
const RECIPE_ID = "0b8d6f4e-1c2a-4f3b-9e7d-5a6b7c8d9e0f";

const RECIPE = {
  id: RECIPE_ID,
  name: "Daiquiri",
  drinkStyle: "sour",
  axes: ["sour", "refreshing"],
  ingredients: ["2 oz Light rum", "1 oz Lime juice"],
};

/** The shared verdict for one recipe: the whole file check on a one entry file. */
const sharedVerdict = (foodIds: readonly string[]): boolean =>
  validateRecipePairingProposals(
    [{ id: RECIPE_ID, pairings: foodIds.map((food_id) => ({ food_id })), none_reason: null }],
    { foodIds: FOOD_IDS, recipeIds: new Set([RECIPE_ID]), requireNoneReason: false },
  ).ok;

describe("pairing-checks drift against packages/shared (AC-13)", () => {
  it("mirrors FOOD_GROUPS and PAIRING_COUNTS", () => {
    expect(FOOD_GROUPS).toEqual(SHARED_FOOD_GROUPS);
    expect(PAIRING_COUNTS).toEqual(SHARED_PAIRING_COUNTS);
  });

  it("builds the same system prompt", () => {
    expect(buildRecipePairingSystemPrompt(FOODS)).toBe(sharedSystemPrompt(FOODS));
  });

  it("describes a recipe the same way, with and without taste axes", () => {
    expect(describeRecipeForPairing(RECIPE)).toBe(sharedDescribe(RECIPE));
    expect(describeRecipeForPairing({ ...RECIPE, axes: [], drinkStyle: "unknown" })).toBe(
      sharedDescribe({ ...RECIPE, axes: [], drinkStyle: "unknown" }),
    );
  });

  it("builds the same ingredient lines", () => {
    const rows = [
      { measure: " 1 oz ", sort_order: 2, ingredients: { name: "Lime juice" } },
      { measure: "2 oz", sort_order: 1, ingredients: { name: "Light rum" } },
      { measure: null, sort_order: 3, ingredients: { name: "Ice" } },
      { measure: null, sort_order: 4, ingredients: null },
    ];
    expect(recipeIngredientLines(rows)).toEqual(sharedIngredientLines(rows));
    expect(recipeIngredientLines(rows)).toEqual(["2 oz Light rum", "1 oz Lime juice", "Ice"]);
    expect(recipeIngredientLines(null)).toEqual(sharedIngredientLines(null));
  });

  it.each([
    [[]],
    [["oysters", "salted_nuts"]],
    [["oysters", "salted_nuts", "dark_chocolate"]],
    [["oysters"]],
    [["oysters", "salted_nuts", "dark_chocolate", "aged_cheddar"]],
    [["oysters", "oysters"]],
    [["oysters", "not_on_list"]],
  ])("gives the same verdict as the shared check for %j", (foodIds) => {
    expect(checkRecipePicks(foodIds, FOOD_IDS).ok).toBe(sharedVerdict(foodIds));
  });
});

describe("checkRecipePicks (AC-14)", () => {
  it("accepts 0, 2, or 3 distinct foods from the list", () => {
    expect(checkRecipePicks([], FOOD_IDS)).toEqual({ ok: true });
    expect(checkRecipePicks(["oysters", "salted_nuts"], FOOD_IDS)).toEqual({ ok: true });
  });

  it("names the reason a pick fails", () => {
    expect(checkRecipePicks(["oysters"], FOOD_IDS)).toEqual({ ok: false, reason: "count" });
    expect(checkRecipePicks(["oysters", "oysters"], FOOD_IDS)).toEqual({
      ok: false,
      reason: "duplicate",
    });
    expect(checkRecipePicks(["oysters", "nope"], FOOD_IDS)).toEqual({
      ok: false,
      reason: "unknown_food",
    });
  });
});

describe("sameIdSet", () => {
  it("needs exactly the batch's ids, each once", () => {
    expect(sameIdSet(["a", "b"], ["b", "a"])).toBe(true);
    expect(sameIdSet(["a", "b"], ["a"])).toBe(false);
    expect(sameIdSet(["a", "b"], ["a", "a"])).toBe(false);
    expect(sameIdSet(["a", "b"], ["a", "c"])).toBe(false);
  });
});

describe("orderFoods", () => {
  it("orders by food group, then sort_order, then id, and skips an unknown group", () => {
    const ordered = orderFoods([
      { id: "brownies", name: "Brownies", food_group: "dessert", sort_order: 1 },
      { id: "popcorn", name: "Popcorn", food_group: "snack", sort_order: 2 },
      { id: "pretzels", name: "Pretzels", food_group: "snack", sort_order: 1 },
      { id: "mystery", name: "Mystery", food_group: "drinks", sort_order: 1 },
    ]);
    expect(ordered.map((f) => f.id)).toEqual(["pretzels", "popcorn", "brownies"]);
  });
});

describe("runCounts (AC-13)", () => {
  it("splits applied picks and counts the ones the RPC skipped as raced", () => {
    expect(
      runCounts({
        considered: 12,
        deferred: 2,
        failed: 3,
        picks: [
          { id: "a", foodIds: ["x", "y"] },
          { id: "b", foodIds: ["x", "y", "z"] },
          { id: "c", foodIds: [] },
          { id: "d", foodIds: [] },
          { id: "e", foodIds: ["x", "y"] },
          { id: "f", foodIds: ["x", "y", "z"] },
          { id: "g", foodIds: ["x", "y"] },
        ],
        appliedIds: ["a", "b", "c", "d", "e", "f"],
      }),
    ).toEqual({
      considered: 12,
      applied: 6,
      raced: 1,
      failed: 3,
      deferred: 2,
      two: 2,
      three: 2,
      none: 2,
    });
  });

  it("is all zero with nothing to do", () => {
    expect(runCounts({ considered: 0, deferred: 0, failed: 0, picks: [], appliedIds: [] })).toEqual(
      { considered: 0, applied: 0, raced: 0, failed: 0, deferred: 0, two: 0, three: 0, none: 0 },
    );
  });
});
