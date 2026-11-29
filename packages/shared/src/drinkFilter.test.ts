import { describe, expect, it } from "vitest";
import { parseDrinkFilter, shouldFilterMocktails, toggleDrinkFilter } from "./drinkFilter";

describe("parseDrinkFilter", () => {
  it("reads mocktails", () => {
    expect(parseDrinkFilter("mocktails")).toBe("mocktails");
  });

  it.each([null, undefined, "", "all", "MOCKTAILS", "1"])("reads %s as all", (value) => {
    expect(parseDrinkFilter(value)).toBe("all");
  });
});

describe("toggleDrinkFilter", () => {
  it("flips between all and mocktails", () => {
    expect(toggleDrinkFilter("all")).toBe("mocktails");
    expect(toggleDrinkFilter("mocktails")).toBe("all");
  });
});

describe("shouldFilterMocktails", () => {
  it("filters an adult who chose mocktails", () => {
    expect(shouldFilterMocktails({ mocktailsMode: false, drinkFilter: "mocktails" })).toBe(true);
  });

  it("does not filter an adult who chose all drinks", () => {
    expect(shouldFilterMocktails({ mocktailsMode: false, drinkFilter: "all" })).toBe(false);
  });

  it("always filters the mocktails only mode, whatever the stored choice", () => {
    expect(shouldFilterMocktails({ mocktailsMode: true, drinkFilter: "all" })).toBe(true);
    expect(shouldFilterMocktails({ mocktailsMode: true, drinkFilter: "mocktails" })).toBe(true);
  });
});
