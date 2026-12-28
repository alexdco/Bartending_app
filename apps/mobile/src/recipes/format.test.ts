import { describe, expect, it } from "vitest";
import { alcoholicStatusLabel } from "./format";

describe("alcoholicStatusLabel", () => {
  it("labels alcoholic and optional alcohol as Cocktail", () => {
    expect(alcoholicStatusLabel("alcoholic")).toBe("Cocktail");
    expect(alcoholicStatusLabel("optional")).toBe("Cocktail");
  });

  it("labels non alcoholic as Mocktail, anything else as Unknown", () => {
    expect(alcoholicStatusLabel("non_alcoholic")).toBe("Mocktail");
    expect(alcoholicStatusLabel("unknown")).toBe("Unknown");
  });
});
