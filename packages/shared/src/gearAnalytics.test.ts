import { describe, expect, it } from "vitest";
import {
  buildGearUpdatedEvent,
  buildOnlyMyGearToggledEvent,
  gearUpdatedEventFor,
} from "./analytics";

describe("gear analytics (spec 0075 AC-16)", () => {
  it("counts each group, null when unset", () => {
    expect(buildGearUpdatedEvent({ tools: ["shaker"], glassFamilies: null })).toEqual({
      name: "gear_updated",
      properties: { tools_count: 1, glass_families_count: null },
    });
    expect(buildGearUpdatedEvent({ tools: [], glassFamilies: ["stemmed", "tall"] })).toEqual({
      name: "gear_updated",
      properties: { tools_count: 0, glass_families_count: 2 },
    });
    // Spec 0094 AC-5: tools_count now ranges 0 to 5.
    expect(
      buildGearUpdatedEvent({
        tools: ["shaker", "mixing_glass", "blender", "strainer", "muddler"],
        glassFamilies: null,
      }),
    ).toEqual({
      name: "gear_updated",
      properties: { tools_count: 5, glass_families_count: null },
    });
  });

  it("never carries which items the user owns", () => {
    const event = buildGearUpdatedEvent({ tools: ["shaker"], glassFamilies: ["tall"] });
    expect(JSON.stringify(event)).not.toMatch(/shaker|tall/);
  });

  it("reports a change to either group", () => {
    expect(
      gearUpdatedEventFor({ tools: null, glassFamilies: null }, { tools: [], glassFamilies: null }),
    ).not.toBeNull();
    expect(
      gearUpdatedEventFor(
        { tools: ["shaker"], glassFamilies: ["tall"] },
        { tools: ["shaker"], glassFamilies: ["tall", "stemmed"] },
      ),
    ).not.toBeNull();
  });

  it("stays silent when only the toggle or nothing changed", () => {
    expect(
      gearUpdatedEventFor(
        { tools: ["shaker", "blender"], glassFamilies: null },
        { tools: ["blender", "shaker"], glassFamilies: null },
      ),
    ).toBeNull();
  });

  it("builds the toggle event with its surface", () => {
    expect(buildOnlyMyGearToggledEvent({ enabled: true, surface: "empty_state" })).toEqual({
      name: "only_my_gear_toggled",
      properties: { enabled: true, surface: "empty_state" },
    });
  });
});
