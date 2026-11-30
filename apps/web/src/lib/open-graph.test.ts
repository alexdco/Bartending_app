import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", () => ({ getTranslations: vi.fn() }));

const { recipeCardImagePath, recipeCardName } = await import("./open-graph");

const recipe = { name: "Негрони", baseName: "Negroni" };

// covers: spec 0071 AC-8, AC-10
describe("recipeCardName", () => {
  it.each(["hi", "ja", "ko", "zh"] as const)("uses the English name in %s", (locale) => {
    expect(recipeCardName(recipe, locale)).toBe("Negroni");
  });

  it.each(["en", "es", "pt", "fr", "ru"] as const)("uses the localized name in %s", (locale) => {
    expect(recipeCardName(recipe, locale)).toBe("Негрони");
  });
});

describe("recipeCardImagePath", () => {
  it("points at the card route under the canonical slug", () => {
    expect(recipeCardImagePath("fr", "negroni-123")).toBe(
      "/fr/recipes/negroni-123/opengraph-image/card",
    );
  });
});
