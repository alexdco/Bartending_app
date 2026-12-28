import { describe, expect, it } from "vitest";
import { alcoholicStatusKey } from "./format";

describe("alcoholicStatusKey", () => {
  it("reads alcoholic and optional alcohol as the Cocktail key", () => {
    expect(alcoholicStatusKey("alcoholic")).toBe("alcoholic");
    expect(alcoholicStatusKey("optional")).toBe("alcoholic");
  });

  it("reads non alcoholic as the Mocktail key, anything else as unknown", () => {
    expect(alcoholicStatusKey("non_alcoholic")).toBe("nonAlcoholic");
    expect(alcoholicStatusKey("unknown")).toBe("unknown");
    expect(alcoholicStatusKey("")).toBe("unknown");
  });
});
