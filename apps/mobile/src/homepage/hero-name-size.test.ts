import { describe, expect, it } from "vitest";

import { heroNameSize } from "./hero-name-size";

describe("heroNameSize (spec 0106 AC-6)", () => {
  it.each([
    ["Addison", 56],
    ["Limona Corona", 44],
    ["Original Bloody Mary", 34],
  ])("sizes %s at %i", (name, size) => {
    expect(heroNameSize(name)).toBe(size);
  });

  it("counts full width letters as two", () => {
    expect(heroNameSize("ネグローニ")).toBe(56);
    expect(heroNameSize("ブラッディマリー")).toBe(44);
  });
});
