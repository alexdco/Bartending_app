import { describe, expect, it } from "vitest";
import {
  INGREDIENT_CATEGORIES,
  isAlcoholicCategory,
  isIngredientCategory,
  isNormalizedNameKey,
} from "./ingredientCategory";

// The same truth table lives in supabase/tests/alcoholic_category_check.sql
// for public.is_alcoholic_category (spec 0066 AC-2). Keep them identical.
const TRUTH_TABLE: ReadonlyArray<readonly [string | null, boolean]> = [
  ["spirit", true],
  ["liqueur", true],
  ["wine_beer", true],
  ["citrus", false],
  ["other", false],
  [null, true],
  ["unknown_x", true],
];

describe("isAlcoholicCategory", () => {
  it.each(TRUTH_TABLE)("%s gives %s", (category, expected) => {
    expect(isAlcoholicCategory(category)).toBe(expected);
  });

  it("covers every known category in the truth table", () => {
    const covered = new Set(TRUTH_TABLE.map(([category]) => category));
    expect(INGREDIENT_CATEGORIES.every((category) => covered.has(category))).toBe(true);
  });
});

describe("isIngredientCategory", () => {
  it("accepts the five categories and nothing else", () => {
    expect(INGREDIENT_CATEGORIES.every(isIngredientCategory)).toBe(true);
    expect(isIngredientCategory("beer")).toBe(false);
    expect(isIngredientCategory("Spirit")).toBe(false);
  });
});

describe("isNormalizedNameKey (spec 0066 AC-8)", () => {
  it.each(["red wine", "apple cider, warmed", "champagne (or dry sparkling wine)"])(
    "accepts %s",
    (key) => {
      expect(isNormalizedNameKey(key)).toBe(true);
    },
  );

  it.each(["", "Red Wine", " red wine", "red wine ", "red  wine", "red\twine", "red\u00a0wine"])(
    "rejects %j",
    (key) => {
      expect(isNormalizedNameKey(key)).toBe(false);
    },
  );
});
