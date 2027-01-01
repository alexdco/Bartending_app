import { describe, expect, it } from "vitest";

import { menuGroups, type MenuAudience } from "./menu-groups";

const itemsFor = (audience: MenuAudience) => menuGroups(audience).flatMap((group) => group.items);

describe("menuGroups (spec 0108 AC-4, AC-6)", () => {
  it("lists every feature for a signed in bartender", () => {
    expect(itemsFor({ mocktailsOnly: false, bartender: true })).toEqual([
      "party",
      "batch",
      "shopping",
      "scan",
      "starterKit",
      "popular",
      "taste",
      "learn",
      "quizzes",
      "invent",
      "myRecipes",
      "submit",
      "service",
    ]);
  });

  it("leaves out only Service without Bartender Mode", () => {
    const all = itemsFor({ mocktailsOnly: false, bartender: true });
    expect(itemsFor({ mocktailsOnly: false, bartender: false })).toEqual(
      all.filter((item) => item !== "service"),
    );
  });

  it("hides bar, quiz and submission features in mocktails only mode, whoever asks", () => {
    const items = itemsFor({ mocktailsOnly: true, bartender: true });
    expect(items).toEqual([
      "party",
      "batch",
      "shopping",
      "scan",
      "starterKit",
      "popular",
      "taste",
      "learn",
      "invent",
    ]);
  });
});
