import { describe, expect, it } from "vitest";
import {
  buildDrinkIdeaOpenedEvent,
  buildMocktailVersionFilterToggledEvent,
  buildPartyDrinkMocktailToggledEvent,
} from "./analytics";

// Spec 0097 AC-17: only the listed properties, nothing about the user.

describe("mocktail version analytics", () => {
  it("builds mocktail_version_filter_toggled with enabled and platform only", () => {
    expect(buildMocktailVersionFilterToggledEvent({ enabled: true, platform: "web" })).toEqual({
      name: "mocktail_version_filter_toggled",
      properties: { enabled: true, platform: "web" },
    });
  });

  it("builds party_drink_mocktail_toggled for the card and for add to party", () => {
    expect(
      buildPartyDrinkMocktailToggledEvent({
        recipeId: "r1",
        enabled: false,
        source: "card",
        platform: "mobile",
      }),
    ).toEqual({
      name: "party_drink_mocktail_toggled",
      properties: { recipe_id: "r1", enabled: false, source: "card", platform: "mobile" },
    });
    expect(
      buildPartyDrinkMocktailToggledEvent({
        recipeId: "r2",
        enabled: true,
        source: "add_to_party",
        platform: "web",
      }).properties,
    ).toEqual({ recipe_id: "r2", enabled: true, source: "add_to_party", platform: "web" });
  });

  it("builds drink_idea_opened with the matched version", () => {
    expect(
      buildDrinkIdeaOpenedEvent({ recipeId: "r3", version: "mocktail", platform: "web" }),
    ).toEqual({
      name: "drink_idea_opened",
      properties: { recipe_id: "r3", version: "mocktail", platform: "web" },
    });
  });
});
