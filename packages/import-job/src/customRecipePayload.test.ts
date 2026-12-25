import { describe, expect, it } from "vitest";
import { toCustomRecipePayload } from "./customRecipePayload";
import type { CustomRecipe } from "./customRecipesSchema";

const recipe: CustomRecipe = {
  slug: "hairy-naval",
  name: "Hairy Naval",
  instructions: "Build over ice.",
  imageUrl: null,
  glass: "Highball Glass",
  alcoholicStatus: "alcoholic",
  ingredients: [{ ingredientName: "peach schnapps", measure: "1 oz" }],
  tags: [],
};

describe("toCustomRecipePayload (spec 0075 AC-1)", () => {
  it("canonicalizes the glass name", () => {
    expect(toCustomRecipePayload(recipe).glass).toBe("Highball glass");
    expect(toCustomRecipePayload({ ...recipe, glass: "  coupe GLASS " }).glass).toBe("Coupe");
  });

  it("keeps a missing glass null and sentence cases an unknown one", () => {
    expect(toCustomRecipePayload({ ...recipe, glass: null }).glass).toBeNull();
    expect(toCustomRecipePayload({ ...recipe, glass: "TIKI Mug" }).glass).toBe("Tiki mug");
  });

  it("canonicalizes ingredient names", () => {
    expect(toCustomRecipePayload(recipe).ingredients[0]?.ingredientName).toBe("Peach Schnapps");
  });
});
