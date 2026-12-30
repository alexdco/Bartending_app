import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import {
  drinkIdeasHiddenByGear,
  fetchDrinkIdeaMatches,
  missingIngredientParts,
  toMissingIngredients,
  type MissingIngredient,
} from "./drinkIdeas";

const row = {
  id: "r1",
  name: "Mojito",
  image_url: null,
  alcoholic_status: "alcoholic",
  missing_ratio: 0,
  missing_ingredients: [],
  base_name: "Mojito",
  missing_tools: ["blender", "muddler"],
  missing_glass_family: "tall",
  hidden_by_gear: 3,
};

function fakeClient(data: unknown[] = [row]) {
  const rpc = vi.fn(() => Promise.resolve({ data, error: null }));
  return { rpc, client: { rpc } as unknown as SupabaseClient<Database> };
}

describe("fetchDrinkIdeaMatches gear (spec 0075)", () => {
  it("omits use_gear by default, so the call is unchanged (AC-5)", async () => {
    const { rpc, client } = fakeClient();
    await fetchDrinkIdeaMatches(client, { locale: "en" });
    expect(rpc).toHaveBeenCalledWith("match_recipes_to_pantry", {
      max_ratio: 0.25,
      page_limit: 20,
      page_offset: 0,
      locale: "en",
    });
  });

  it("sends use_gear and maps the gear columns (AC-6, AC-11)", async () => {
    const { rpc, client } = fakeClient();
    const [match] = await fetchDrinkIdeaMatches(client, { useGear: true, mocktailsOnly: true });
    expect(rpc).toHaveBeenCalledWith(
      "match_recipes_to_pantry",
      expect.objectContaining({ use_gear: true, mocktails_only: true }),
    );
    expect(match).toMatchObject({
      missingTools: ["blender", "muddler"],
      missingGlassFamily: "tall",
      hiddenByGear: 3,
    });
  });
});

describe("drinkIdeasHiddenByGear (spec 0075 AC-11)", () => {
  it("probes the same match without gear, one row", async () => {
    const { rpc, client } = fakeClient();
    await expect(
      drinkIdeasHiddenByGear(client, { locale: "es", mocktailsOnly: true }),
    ).resolves.toBe(true);
    expect(rpc).toHaveBeenCalledWith("match_recipes_to_pantry", {
      max_ratio: 0.25,
      page_limit: 1,
      page_offset: 0,
      locale: "es",
      mocktails_only: true,
    });
  });

  it("is false when nothing matches even without gear", async () => {
    const { client } = fakeClient([]);
    await expect(drinkIdeasHiddenByGear(client, {})).resolves.toBe(false);
  });
});

describe("fetchDrinkIdeaMatches version (spec 0097 AC-8)", () => {
  it("maps a mocktail row", async () => {
    const { client } = fakeClient([{ ...row, version: "mocktail" }]);
    const [match] = await fetchDrinkIdeaMatches(client);
    expect(match?.version).toBe("mocktail");
  });

  it.each([[undefined], [null], ["original"], ["something-else"]])(
    "reads %j as original",
    async (version) => {
      const { client } = fakeClient([{ ...row, version }]);
      const [match] = await fetchDrinkIdeaMatches(client);
      expect(match?.version).toBe("original");
    },
  );
});

describe("toMissingIngredients (spec 0111 AC-8)", () => {
  it("maps owned_swap, and reads a missing one as null", () => {
    expect(
      toMissingIngredients([
        { id: "lime", name: "Lime Juice", owned_swap: { id: "lemon", name: "Lemon Juice" } },
        { id: "mint", name: "Mint" },
      ]),
    ).toEqual([
      { id: "lime", name: "Lime Juice", ownedSwap: { id: "lemon", name: "Lemon Juice" } },
      { id: "mint", name: "Mint", ownedSwap: null },
    ]);
  });

  it("fails closed on malformed input", () => {
    expect(toMissingIngredients(null)).toEqual([]);
    expect(
      toMissingIngredients([
        null,
        { id: 1, name: "x" },
        { id: "a", name: "A", owned_swap: { id: "b" } },
      ]),
    ).toEqual([{ id: "a", name: "A", ownedSwap: null }]);
  });
});

describe("missingIngredientParts (spec 0111 AC-9)", () => {
  const item = (name: string, swap: string | null = null): MissingIngredient => ({
    id: name,
    name,
    ownedSwap: swap === null ? null : { id: swap, name: swap },
  });

  it("caps at 3 ingredients whatever the labels", () => {
    expect(
      missingIngredientParts([item("Lime", "Lemon"), item("Mint"), item("Soda"), item("Bitters")]),
    ).toEqual({
      shown: [
        { name: "Lime", ownedSwapName: "Lemon" },
        { name: "Mint", ownedSwapName: null },
        { name: "Soda", ownedSwapName: null },
      ],
      remaining: 1,
    });
  });

  it("shows everything under the cap", () => {
    expect(missingIngredientParts([item("Lime")])).toEqual({
      shown: [{ name: "Lime", ownedSwapName: null }],
      remaining: 0,
    });
  });
});
