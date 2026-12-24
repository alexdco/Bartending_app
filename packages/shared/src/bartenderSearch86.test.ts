import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BarRecipe, BartenderSearchResult } from "./bar";
import {
  catalogResultIds,
  eightySixedIngredientIds,
  fetchRecipeIdsUsingIngredients,
  searchResultKey,
  searchResultsUsing86,
} from "./bartenderSearch86";
import type { Database } from "./database.types";

function result(
  kind: BartenderSearchResult["kind"],
  id: string,
  tier: BartenderSearchResult["tier"] = 6,
): BartenderSearchResult {
  return { kind, id, name: id, tier, score: 1 };
}

function houseRecipe(id: string, ingredientIds: readonly string[]): BarRecipe {
  return {
    id,
    baseRecipeId: null,
    name: id,
    method: null,
    straining: null,
    instructions: null,
    glass: null,
    ice: null,
    garnish: null,
    alcoholFree: false,
    ingredients: ingredientIds.map((ingredientId, sortOrder) => ({
      ingredientId,
      name: ingredientId,
      amountValue: null,
      amountUnit: null,
      sortOrder,
    })),
  };
}

describe("eightySixedIngredientIds", () => {
  it("keeps only entries marked 86'd", () => {
    expect(
      eightySixedIngredientIds({
        stock86: [
          { ingredientId: "lime", is86d: true },
          { ingredientId: "gin", is86d: false },
        ],
      }),
    ).toEqual(["lime"]);
  });
});

describe("catalogResultIds", () => {
  it("returns catalog ids only, deduplicated and sorted", () => {
    expect(
      catalogResultIds([
        result("recipe", "b", 3),
        result("bar_recipe", "house"),
        result("recipe", "a"),
        result("recipe", "b", 6),
      ]),
    ).toEqual(["a", "b"]);
  });
});

describe("searchResultsUsing86", () => {
  const results = [
    result("bar_recipe", "house-daiquiri", 1),
    result("bar_recipe", "house-negroni", 2),
    result("recipe", "margarita", 5),
    result("recipe", "old-fashioned", 6),
  ];

  it("marks a house recipe whose ingredients include an 86'd one", () => {
    const marked = searchResultsUsing86({
      results,
      serviceData: {
        stock86: [{ ingredientId: "lime", is86d: true }],
        houseRecipes: [
          houseRecipe("house-daiquiri", ["rum", "lime"]),
          houseRecipe("house-negroni", ["gin", "campari"]),
        ],
      },
      catalogRecipeIdsUsing86: [],
    });

    expect([...marked]).toEqual([searchResultKey(results[0])]);
  });

  it("marks catalog recipes from the lookup", () => {
    const marked = searchResultsUsing86({
      results,
      serviceData: { stock86: [{ ingredientId: "lime", is86d: true }], houseRecipes: [] },
      catalogRecipeIdsUsing86: ["margarita"],
    });

    expect(marked.has("recipe:margarita")).toBe(true);
    expect(marked.has("recipe:old-fashioned")).toBe(false);
  });

  it("marks nothing when no ingredient is 86'd, even if the lookup is stale", () => {
    const marked = searchResultsUsing86({
      results,
      serviceData: {
        stock86: [{ ingredientId: "lime", is86d: false }],
        houseRecipes: [houseRecipe("house-daiquiri", ["rum", "lime"])],
      },
      catalogRecipeIdsUsing86: ["margarita"],
    });

    expect(marked.size).toBe(0);
  });

  it("leaves a house recipe outside this bar's snapshot unmarked", () => {
    const marked = searchResultsUsing86({
      results: [result("bar_recipe", "other-bar-recipe", 3)],
      serviceData: { stock86: [{ ingredientId: "lime", is86d: true }], houseRecipes: [] },
      catalogRecipeIdsUsing86: ["other-bar-recipe"],
    });

    expect(marked.size).toBe(0);
  });

  it("does not mark a house recipe from a catalog id that happens to match", () => {
    const marked = searchResultsUsing86({
      results: [result("bar_recipe", "shared-id"), result("recipe", "shared-id")],
      serviceData: {
        stock86: [{ ingredientId: "lime", is86d: true }],
        houseRecipes: [houseRecipe("shared-id", ["gin"])],
      },
      catalogRecipeIdsUsing86: ["shared-id"],
    });

    expect([...marked]).toEqual(["recipe:shared-id"]);
  });
});

describe("fetchRecipeIdsUsingIngredients", () => {
  function fakeClient(response: { data: { recipe_id: string }[] | null; error: Error | null }) {
    const secondIn = vi.fn().mockResolvedValue(response);
    const firstIn = vi.fn().mockReturnValue({ in: secondIn });
    const select = vi.fn().mockReturnValue({ in: firstIn });
    const from = vi.fn().mockReturnValue({ select });
    return {
      client: { from } as unknown as SupabaseClient<Database>,
      from,
      select,
      firstIn,
      secondIn,
    };
  }

  it("skips the request when either list is empty", async () => {
    const fake = fakeClient({ data: [], error: null });

    await expect(fetchRecipeIdsUsingIngredients(fake.client, [], ["lime"])).resolves.toEqual([]);
    await expect(fetchRecipeIdsUsingIngredients(fake.client, ["a"], [])).resolves.toEqual([]);
    expect(fake.from).not.toHaveBeenCalled();
  });

  it("filters recipe_ingredients by both lists and deduplicates recipe ids", async () => {
    const fake = fakeClient({
      data: [{ recipe_id: "margarita" }, { recipe_id: "margarita" }, { recipe_id: "daiquiri" }],
      error: null,
    });

    const ids = await fetchRecipeIdsUsingIngredients(
      fake.client,
      ["margarita", "daiquiri", "negroni"],
      ["lime", "lemon"],
    );

    expect(fake.from).toHaveBeenCalledWith("recipe_ingredients");
    expect(fake.select).toHaveBeenCalledWith("recipe_id");
    expect(fake.firstIn).toHaveBeenCalledWith("recipe_id", ["margarita", "daiquiri", "negroni"]);
    expect(fake.secondIn).toHaveBeenCalledWith("ingredient_id", ["lime", "lemon"]);
    expect(ids).toEqual(["margarita", "daiquiri"]);
  });

  it("throws the Supabase error", async () => {
    const failure = new Error("network");
    const fake = fakeClient({ data: null, error: failure });

    await expect(fetchRecipeIdsUsingIngredients(fake.client, ["a"], ["lime"])).rejects.toBe(
      failure,
    );
  });
});
