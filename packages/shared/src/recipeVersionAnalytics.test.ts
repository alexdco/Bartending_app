import { describe, expect, it } from "vitest";
import {
  buildRecipeVersionDeletedEvent,
  buildRecipeVersionSubmitOpenedEvent,
  recipeVersionSavedEventFor,
} from "./analytics";
import type { SaveRecipeVersionInput } from "./recipeVersions";

const recipeId = "5b1f0c2e-3d4a-4b5c-8d6e-7f8091a2b3c4";
const gin = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

const input: SaveRecipeVersionInput = {
  id: "1f2e3d4c-5b6a-4978-8695-a4b3c2d1e0f9",
  recipeId,
  origin: "mocktail",
  expectedUpdatedAt: null,
  draft: {
    name: "My secret twist",
    instructions: "Shake hard with my special trick.",
    lines: [
      { key: "a", ingredientId: gin, name: "Gin", measure: "2 oz" },
      { key: "b", ingredientId: null, name: "Grandma's syrup", measure: "1 tsp" },
      { key: "c", ingredientId: null, name: "Lime", measure: "" },
    ],
  },
};

describe("recipeVersionSavedEventFor (spec 0083 AC-22)", () => {
  it("reports a create with the origin, original, and line counts", () => {
    expect(recipeVersionSavedEventFor(input)).toEqual({
      name: "recipe_version_saved",
      properties: {
        action: "created",
        origin: "mocktail",
        recipe_id: recipeId,
        line_count: 3,
        free_text_line_count: 2,
      },
    });
  });

  it("reports an update, and a missing original as null", () => {
    const event = recipeVersionSavedEventFor({
      ...input,
      recipeId: "",
      expectedUpdatedAt: "2026-12-05T10:00:00Z",
    });
    expect(event.properties.action).toBe("updated");
    expect(event.properties.recipe_id).toBeNull();
  });

  it("never carries the name, line text, or instructions", () => {
    const sent = JSON.stringify(recipeVersionSavedEventFor(input));
    expect(sent).not.toContain("secret");
    expect(sent).not.toContain("Grandma");
    expect(sent).not.toContain("special trick");
    expect(sent).not.toContain("2 oz");
  });
});

describe("recipe version delete and submit events (spec 0083 AC-22)", () => {
  it("sends only the original's id on delete", () => {
    expect(buildRecipeVersionDeletedEvent({ recipe_id: recipeId })).toEqual({
      name: "recipe_version_deleted",
      properties: { recipe_id: recipeId },
    });
    expect(buildRecipeVersionDeletedEvent({ recipe_id: null }).properties).toEqual({
      recipe_id: null,
    });
  });

  it("sends the original's id and whether it is a resubmit", () => {
    expect(buildRecipeVersionSubmitOpenedEvent({ recipe_id: recipeId, resubmit: true })).toEqual({
      name: "recipe_version_submit_opened",
      properties: { recipe_id: recipeId, resubmit: true },
    });
  });
});
