import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import type { AdminRecipeFormValues } from "../adminRecipes";
import { approveRecipeSubmission } from "./api";

const values: AdminRecipeFormValues = {
  recipeId: null,
  name: "Hairy Naval",
  instructions: "Build over ice.",
  glass: "Highball Glass",
  alcoholicStatus: "alcoholic",
  region: null,
  ingredients: [{ name: "Peach Schnapps", measure: "1 oz" }],
  tags: [],
  flavorProfile: null,
  method: "build",
  setMethod: true,
  fameScore: "",
  drinkStyle: null,
  drinkStyleNote: "",
  bartenderTip: "",
  presentationTip: "",
  foodPairings: [null, null, null],
  loadedFoodPairings: [],
};

describe("approveRecipeSubmission (spec 0075 AC-1)", () => {
  it("sends the canonical glass name to the approve function", async () => {
    const invoke = vi.fn(() => Promise.resolve({ data: { recipe_id: "r1" }, error: null }));
    const rpc = vi.fn(() => Promise.resolve({ data: null, error: null }));
    const client = { functions: { invoke }, rpc } as unknown as SupabaseClient<Database>;

    const result = await approveRecipeSubmission(client, {
      submissionId: "s1",
      expectedUpdatedAt: "2026-12-01T00:00:00Z",
      keepPhoto: false,
      values,
    });

    expect(result).toEqual({ data: { recipeId: "r1" }, error: null });
    expect(invoke).toHaveBeenCalledWith(
      "admin-approve-submission",
      expect.objectContaining({
        body: expect.objectContaining({
          recipe: expect.objectContaining({ glass: "Highball glass" }),
        }),
      }),
    );
  });
});

describe("approveRecipeSubmission flavor profile (spec 0081 AC-20)", () => {
  it("sends name and axis objects as flavor_profile", async () => {
    const invoke = vi.fn(() => Promise.resolve({ data: { recipe_id: "r1" }, error: null }));
    const rpc = vi.fn(() => Promise.resolve({ data: null, error: null }));
    const client = { functions: { invoke }, rpc } as unknown as SupabaseClient<Database>;

    await approveRecipeSubmission(client, {
      submissionId: "s1",
      expectedUpdatedAt: "2026-12-01T00:00:00Z",
      keepPhoto: false,
      values: {
        ...values,
        flavorProfile: [
          { name: " Zingy ", axis: "sour" },
          { name: "Tart", axis: null },
          { name: "tart", axis: "sweet" },
        ],
      },
    });

    expect(invoke).toHaveBeenCalledWith(
      "admin-approve-submission",
      expect.objectContaining({
        body: expect.objectContaining({
          recipe: expect.objectContaining({
            flavor_profile: [
              { name: "Zingy", axis: "sour" },
              { name: "Tart", axis: null },
            ],
          }),
        }),
      }),
    );
  });
});
