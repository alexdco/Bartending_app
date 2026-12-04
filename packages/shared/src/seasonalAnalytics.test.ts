import { describe, expect, it } from "vitest";
import { buildDrinkOfTheDayOpenedEvent, buildSeasonalCollectionOpenedEvent } from "./analytics";

const recipeId = "5b1f0c2e-3d4a-4b5c-8d6e-7f8091a2b3c4";

describe("buildDrinkOfTheDayOpenedEvent (spec 0080 AC-16)", () => {
  it("sends only the recipe id", () => {
    expect(buildDrinkOfTheDayOpenedEvent({ recipe_id: recipeId })).toEqual({
      name: "drink_of_the_day_opened",
      properties: { recipe_id: recipeId },
    });
  });
});

describe("buildSeasonalCollectionOpenedEvent (spec 0080 AC-16)", () => {
  it("sends the slug and the homepage row source", () => {
    expect(buildSeasonalCollectionOpenedEvent({ slug: "christmas", source: "home_row" })).toEqual({
      name: "seasonal_collection_opened",
      properties: { slug: "christmas", source: "home_row" },
    });
  });

  it("sends the slug and the index source", () => {
    expect(
      buildSeasonalCollectionOpenedEvent({ slug: "summer-spritzes", source: "index" }).properties,
    ).toEqual({ slug: "summer-spritzes", source: "index" });
  });
});
