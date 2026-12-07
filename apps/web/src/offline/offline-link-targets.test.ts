import { describe, expect, it } from "vitest";
import { offlineLinkSections, type OfflineLinkInputs } from "./offline-link-targets";

const NEGRONI = "11111111-1111-4111-8111-111111111111";
const MOJITO = "22222222-2222-4222-8222-222222222222";
const UNSAVED = "33333333-3333-4333-8333-333333333333";

const base: OfflineLinkInputs = {
  locale: "en",
  recentlyViewedIds: [NEGRONI, UNSAVED, MOJITO],
  savedRecipe: (id) =>
    id === NEGRONI
      ? { name: "Negroni", baseName: "Negroni" }
      : id === MOJITO
        ? { name: "Mojito", baseName: "Mojito" }
        : undefined,
  bartenderModeEnabled: undefined,
  quickBuilds: [],
};

describe("offlineLinkSections (AC-7)", () => {
  it("links each recently viewed recipe whose data is saved, by name, in order", () => {
    expect(offlineLinkSections(base).recentRecipes).toEqual([
      { href: `/en/recipes/negroni-${NEGRONI}`, name: "Negroni" },
      { href: `/en/recipes/mojito-${MOJITO}`, name: "Mojito" },
    ]);
  });

  it("returns nothing beyond the core links when nothing is saved", () => {
    const sections = offlineLinkSections({
      ...base,
      recentlyViewedIds: [UNSAVED],
      bartenderModeEnabled: false,
    });
    expect(sections).toEqual({ recentRecipes: [], quickBuilds: null });
  });

  it("hides the Bartender Mode section unless the saved profile has it on", () => {
    const quickBuilds = [
      { queryKey: ["quick-build-recipe", "recipe", NEGRONI], data: { name: "Negroni" } },
    ];
    expect(offlineLinkSections({ ...base, quickBuilds }).quickBuilds).toBeNull();
    expect(
      offlineLinkSections({ ...base, quickBuilds, bartenderModeEnabled: false }).quickBuilds,
    ).toBeNull();
  });

  it("lists each saved Quick Build recipe with Bartender Mode on", () => {
    const sections = offlineLinkSections({
      ...base,
      bartenderModeEnabled: true,
      quickBuilds: [
        { queryKey: ["quick-build-recipe", "recipe", NEGRONI], data: { name: "Negroni" } },
        { queryKey: ["quick-build-recipe", "bar_recipe", "house-1"], data: { name: "House Sour" } },
        { queryKey: ["quick-build-recipe", "recipe", UNSAVED], data: undefined },
        { queryKey: ["quick-build-recipe", "recipe", "gone"], data: null },
        { queryKey: ["quick-build-recipe", "other", "x"], data: { name: "Bad kind" } },
      ],
    });
    expect(sections.quickBuilds).toEqual([
      { href: `/en/service/build/recipe/${NEGRONI}`, name: "Negroni" },
      { href: "/en/service/build/bar_recipe/house-1", name: "House Sour" },
    ]);
  });
});
