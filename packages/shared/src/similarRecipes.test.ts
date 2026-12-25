import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import type { Database } from "./database.types";
import {
  SIMILAR_RECIPES_LIMIT,
  fetchSimilarRecipes,
  similarRecipesArgs,
  similarRecipesQueryKey,
} from "./similarRecipes";

const ROW = {
  id: "r2",
  name: "Sour de tequila",
  base_name: "Tequila Sour",
  image_url: "https://example.com/t.jpg",
  alcoholic_status: "alcoholic",
};

function fakeClient(result: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockResolvedValue(result);
  return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
}

describe("similarRecipesArgs (AC-17, AC-18)", () => {
  it("asks for 6 in English by default, without mocktails_only", () => {
    expect(similarRecipesArgs({ recipeId: "r1" })).toEqual({
      p_recipe_id: "r1",
      page_limit: SIMILAR_RECIPES_LIMIT,
      locale: "en",
    });
    expect(SIMILAR_RECIPES_LIMIT).toBe(6);
  });

  it("passes the locale and mocktails_only when the mode is on", () => {
    expect(similarRecipesArgs({ recipeId: "r1", locale: "es", mocktailsOnly: true })).toEqual({
      p_recipe_id: "r1",
      page_limit: 6,
      locale: "es",
      mocktails_only: true,
    });
  });
});

describe("similarRecipesQueryKey (AC-21)", () => {
  it("changes with the tasteKey, mode, and locale", () => {
    const base = similarRecipesQueryKey("r1", "en", false, "none");
    expect(similarRecipesQueryKey("r1", "en", false, "2026-12-04T18:00:00Z")).not.toEqual(base);
    expect(similarRecipesQueryKey("r1", "en", true, "none")).not.toEqual(base);
    expect(similarRecipesQueryKey("r1", "fr", false, "none")).not.toEqual(base);
    expect(base[0]).toBe("similar-recipes");
  });
});

describe("fetchSimilarRecipes", () => {
  it("calls similar_recipes and maps rows", async () => {
    const { client, rpc } = fakeClient({ data: [ROW], error: null });
    const result = await fetchSimilarRecipes(client, { recipeId: "r1", locale: "es" });
    expect(rpc).toHaveBeenCalledWith("similar_recipes", {
      p_recipe_id: "r1",
      page_limit: 6,
      locale: "es",
    });
    expect(result).toEqual({
      ok: true,
      value: [
        {
          id: "r2",
          name: "Sour de tequila",
          baseName: "Tequila Sour",
          imageUrl: "https://example.com/t.jpg",
          alcoholicStatus: "alcoholic",
        },
      ],
    });
  });

  it("returns an empty list for no rows (the section hides)", async () => {
    const { client } = fakeClient({ data: null, error: null });
    expect(await fetchSimilarRecipes(client, { recipeId: "missing" })).toEqual({
      ok: true,
      value: [],
    });
  });

  it("returns an explicit error when the call fails", async () => {
    const cause = { code: "500" };
    const { client } = fakeClient({ data: null, error: cause });
    expect(await fetchSimilarRecipes(client, { recipeId: "r1" })).toEqual({
      ok: false,
      error: "unknown",
      cause,
    });
  });
});
