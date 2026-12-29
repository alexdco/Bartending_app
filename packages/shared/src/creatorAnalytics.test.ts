import { describe, expect, it } from "vitest";
import {
  buildCreatorCreditTappedEvent,
  buildCreatorPageViewedEvent,
  buildCreatorPageVisibilityChangedEvent,
} from "./creatorAnalytics";

describe("creator analytics (spec 0110 AC-17)", () => {
  it("names each event and keeps only its own fields", () => {
    const wider = {
      public_id: "abcdk23m9z",
      is_owner: false,
      recipe_count: 3,
      display_name: "Ana",
    };
    expect(buildCreatorPageViewedEvent(wider)).toEqual({
      name: "creator_page_viewed",
      properties: { public_id: "abcdk23m9z", is_owner: false, recipe_count: 3 },
    });
    expect(
      buildCreatorCreditTappedEvent({
        recipe_id: "r1",
        public_id: "abcdk23m9z",
        ...{ name: "Ana" },
      }),
    ).toEqual({
      name: "creator_credit_tapped",
      properties: { recipe_id: "r1", public_id: "abcdk23m9z" },
    });
    expect(buildCreatorPageVisibilityChangedEvent({ hidden: true })).toEqual({
      name: "creator_page_visibility_changed",
      properties: { hidden: true },
    });
  });

  it("never carries a display name", () => {
    const events = [
      buildCreatorPageViewedEvent({ public_id: "abcdk23m9z", is_owner: true, recipe_count: 1 }),
      buildCreatorCreditTappedEvent({ recipe_id: "r1", public_id: "abcdk23m9z" }),
      buildCreatorPageVisibilityChangedEvent({ hidden: false }),
    ];
    events.forEach((event) => expect(JSON.stringify(event.properties)).not.toMatch(/name/));
  });
});
