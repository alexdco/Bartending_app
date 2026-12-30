import { describe, expect, it } from "vitest";
import { buildMocktailToggledEvent, mocktailAlternativePickedEventFor } from "./analytics";
import { buildMocktailVersion } from "./mocktailVersion";
import type { NaSwap, RecipeIngredientDetail } from "./recipes";

// Spec 0076 AC-15: the make it a mocktail events.

function swap(id: string): NaSwap {
  return {
    substituteIngredientId: id,
    name: `NA ${id}`,
    ratio: 1,
    note: null,
    category: "other",
    allergens: [],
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
    category: "spirit",
    isStaple: false,
    allergens: [],
    swapsReviewed: true,
    swaps: [],
    naSwaps: [],
    abv: null,
    volumeRole: null,
    noMeasureReviewed: false,
    ...extra,
  };
}

// A Negroni style recipe: gin with two swaps, vermouth with one, bitters with none.
const ingredients = [
  line("gin", 1, { naSwaps: [swap("na-gin"), swap("na-botanical")] }),
  line("vermouth", 2, { category: "wine_beer", naSwaps: [swap("na-vermouth")] }),
  line("bitters", 3, { category: "liqueur" }),
  line("orange", 4, { category: "other" }),
];
const version = buildMocktailVersion({ ingredients, picks: {} });

describe("buildMocktailToggledEvent", () => {
  it("counts the mocktail version, also when the switch goes off", () => {
    for (const enabled of [true, false]) {
      expect(
        buildMocktailToggledEvent({ recipeId: "r1", enabled, version, platform: "web" }),
      ).toEqual({
        name: "mocktail_toggled",
        properties: {
          recipe_id: "r1",
          enabled,
          fully_alcohol_free: false,
          swapped_count: 2,
          no_swap_count: 1,
          platform: "web",
        },
      });
    }
  });

  it("reports a fully alcohol free version", () => {
    const allSwapped = buildMocktailVersion({ ingredients: ingredients.slice(0, 2), picks: {} });
    expect(
      buildMocktailToggledEvent({
        recipeId: "r1",
        enabled: true,
        version: allSwapped,
        platform: "mobile",
      }).properties,
    ).toMatchObject({ fully_alcohol_free: true, swapped_count: 2, no_swap_count: 0 });
  });
});

describe("mocktailAlternativePickedEventFor", () => {
  const ginKey = version.lines[0]?.lineKey ?? "";

  it("names the original ingredient and the picked swap", () => {
    expect(
      mocktailAlternativePickedEventFor({
        recipeId: "r1",
        version,
        lineKey: ginKey,
        substituteIngredientId: "na-botanical",
        platform: "mobile",
      }),
    ).toEqual({
      name: "mocktail_alternative_picked",
      properties: {
        recipe_id: "r1",
        ingredient_id: "gin",
        substitute_ingredient_id: "na-botanical",
        platform: "mobile",
      },
    });
  });

  it("sends nothing for the swap already in use, an unknown swap, or a line without swaps", () => {
    const base = { recipeId: "r1", version, platform: "web" as const };
    expect(
      mocktailAlternativePickedEventFor({
        ...base,
        lineKey: ginKey,
        substituteIngredientId: "na-gin",
      }),
    ).toBeNull();
    expect(
      mocktailAlternativePickedEventFor({
        ...base,
        lineKey: ginKey,
        substituteIngredientId: "rum",
      }),
    ).toBeNull();
    expect(
      mocktailAlternativePickedEventFor({
        ...base,
        lineKey: version.lines[2]?.lineKey ?? "",
        substituteIngredientId: "na-gin",
      }),
    ).toBeNull();
  });
});
