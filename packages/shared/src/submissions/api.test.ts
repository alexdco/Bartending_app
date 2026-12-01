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
  fameScore: "",
  drinkStyle: null,
  drinkStyleNote: "",
  bartenderTip: "",
  presentationTip: "",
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
