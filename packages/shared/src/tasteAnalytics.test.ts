import { describe, expect, it } from "vitest";
import { NEUTRAL_TASTE_VALUES, withTaste } from "./tasteProfile";
import {
  buildSimilarDrinkClickedEvent,
  buildTasteProfileResetEvent,
  buildTasteQuizCardDismissedEvent,
  buildTasteQuizCompletedEvent,
  tasteProfileUpdatedEventFor,
} from "./tasteAnalytics";

const web = { platform: "web", mocktailsOnly: false } as const;
const mobileMocktails = { platform: "mobile", mocktailsOnly: true } as const;

const values = withTaste(withTaste(NEUTRAL_TASTE_VALUES, "sour", 2), "sweet", -2);

describe("taste analytics (spec 0081 AC-22)", () => {
  it("quiz completed carries the eight values, the platform, and the mode", () => {
    expect(buildTasteQuizCompletedEvent(values, web)).toEqual({
      name: "taste_quiz_completed",
      properties: {
        platform: "web",
        mocktails_only: false,
        sweet: -2,
        sour: 2,
        bitter: 0,
        boozy: 0,
        fruity: 0,
        refreshing: 0,
        creamy: 0,
        spicy: 0,
      },
    });
  });

  it("profile updated lists the changed tastes in quiz order", () => {
    const saved = withTaste(withTaste(values, "spicy", 1), "bitter", -1);
    expect(tasteProfileUpdatedEventFor(values, saved, mobileMocktails)).toEqual({
      name: "taste_profile_updated",
      properties: {
        platform: "mobile",
        mocktails_only: true,
        sweet: -2,
        sour: 2,
        bitter: -1,
        boozy: 0,
        fruity: 0,
        refreshing: 0,
        creamy: 0,
        spicy: 1,
        changed_tastes: ["bitter", "spicy"],
      },
    });
  });

  it("profile updated is null when nothing changed", () => {
    expect(tasteProfileUpdatedEventFor(values, { ...values }, web)).toBeNull();
  });

  it("a change made and undone within one debounce sends nothing", () => {
    const back = withTaste(withTaste(values, "fruity", 2), "fruity", 0);
    expect(tasteProfileUpdatedEventFor(values, back, web)).toBeNull();
  });

  it("reset and card dismissed carry only the context", () => {
    expect(buildTasteProfileResetEvent(web)).toEqual({
      name: "taste_profile_reset",
      properties: { platform: "web", mocktails_only: false },
    });
    expect(buildTasteQuizCardDismissedEvent(mobileMocktails)).toEqual({
      name: "taste_quiz_card_dismissed",
      properties: { platform: "mobile", mocktails_only: true },
    });
  });

  it("similar drink clicked carries both recipe ids and the position", () => {
    expect(
      buildSimilarDrinkClickedEvent({ fromRecipeId: "a", toRecipeId: "b", position: 3 }, web),
    ).toEqual({
      name: "similar_drink_clicked",
      properties: {
        platform: "web",
        mocktails_only: false,
        from_recipe_id: "a",
        to_recipe_id: "b",
        position: 3,
      },
    });
  });
});
