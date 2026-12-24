import { describe, expect, it } from "vitest";
import { buildStrengthInfoOpenedEvent } from "./analytics";

const recipeId = "5b1f0c2e-3d4a-4b5c-8d6e-7f8091a2b3c4";

describe("buildStrengthInfoOpenedEvent (spec 0078 AC-12)", () => {
  it("maps each shown state to its snake case value", () => {
    expect(buildStrengthInfoOpenedEvent({ recipeId, state: "full", platform: "web" })).toEqual({
      name: "strength_info_opened",
      properties: { recipe_id: recipeId, state: "full", platform: "web" },
    });
    expect(
      buildStrengthInfoOpenedEvent({ recipeId, state: "drinksOnly", platform: "ios" })?.properties
        .state,
    ).toBe("drinks_only");
    expect(
      buildStrengthInfoOpenedEvent({ recipeId, state: "insufficient", platform: "android" })
        ?.properties,
    ).toEqual({ recipe_id: recipeId, state: "insufficient", platform: "android" });
  });

  it("maps the noEstimate state to no_estimate (spec 0096 AC-11)", () => {
    expect(
      buildStrengthInfoOpenedEvent({ recipeId, state: "noEstimate", platform: "web" })?.properties
        .state,
    ).toBe("no_estimate");
  });

  it("sends nothing for the none state", () => {
    expect(buildStrengthInfoOpenedEvent({ recipeId, state: "none", platform: "web" })).toBeNull();
  });
});
