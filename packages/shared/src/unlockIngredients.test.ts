import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import {
  fetchUnlockIngredients,
  parseUnlockPreviewRecipes,
  splitUnlockPreview,
  UNLOCK_INGREDIENTS_LIMIT,
} from "./unlockIngredients";

const clientWith = (result: { data: unknown; error: unknown }) => {
  const rpc = vi.fn(() => Promise.resolve(result));
  const client = { rpc } as unknown as SupabaseClient<Database>;
  return { client, rpc };
};

describe("fetchUnlockIngredients (spec 0070)", () => {
  it("maps rows and parses the preview recipes", async () => {
    const { client } = clientWith({
      data: [
        {
          ingredient_id: "campari",
          name: "Campari",
          unlock_count: 2,
          on_shopping_list: true,
          preview_recipes: [
            { id: "r1", name: "Negroni", base_name: "Negroni" },
            { id: "r2", name: "Americano", base_name: "Americano" },
          ],
        },
      ],
      error: null,
    });

    await expect(fetchUnlockIngredients(client)).resolves.toEqual([
      {
        ingredientId: "campari",
        name: "Campari",
        unlockCount: 2,
        onShoppingList: true,
        previewRecipes: [
          { id: "r1", name: "Negroni", baseName: "Negroni" },
          { id: "r2", name: "Americano", baseName: "Americano" },
        ],
      },
    ]);
  });

  it("omits mocktails_only when false and sends it when true (AC-8)", async () => {
    const { client, rpc } = clientWith({ data: [], error: null });

    await fetchUnlockIngredients(client, { locale: "es" });
    expect(rpc).toHaveBeenLastCalledWith("rank_unlock_ingredients", {
      result_limit: UNLOCK_INGREDIENTS_LIMIT,
      locale: "es",
    });

    await fetchUnlockIngredients(client, { locale: "es", mocktailsOnly: true });
    expect(rpc).toHaveBeenLastCalledWith("rank_unlock_ingredients", {
      result_limit: UNLOCK_INGREDIENTS_LIMIT,
      locale: "es",
      mocktails_only: true,
    });
  });

  it("returns [] for null data", async () => {
    const { client } = clientWith({ data: null, error: null });
    await expect(fetchUnlockIngredients(client)).resolves.toEqual([]);
  });

  it("throws the Supabase error", async () => {
    const error = { message: "no active session", code: "28000" };
    const { client } = clientWith({ data: null, error });
    await expect(fetchUnlockIngredients(client)).rejects.toBe(error);
  });
});

describe("parseUnlockPreviewRecipes", () => {
  it.each([null, "x", {}, [{ id: "r1", name: "Negroni" }], [{ id: 1, name: "a", base_name: "a" }]])(
    "turns malformed input %j into []",
    (value) => {
      expect(parseUnlockPreviewRecipes(value)).toEqual([]);
    },
  );
});

describe("splitUnlockPreview (AC-5)", () => {
  const preview = [
    { id: "r1", name: "A", baseName: "A" },
    { id: "r2", name: "B", baseName: "B" },
    { id: "r3", name: "C", baseName: "C" },
  ];

  it("counts the drinks past the preview", () => {
    expect(splitUnlockPreview(preview, 7)).toEqual({ shown: preview, remaining: 4 });
  });

  it("has nothing remaining when the preview covers every drink", () => {
    expect(splitUnlockPreview(preview.slice(0, 2), 2)).toEqual({
      shown: preview.slice(0, 2),
      remaining: 0,
    });
  });
});
