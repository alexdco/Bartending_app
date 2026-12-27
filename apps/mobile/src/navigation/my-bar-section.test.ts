import { describe, expect, it } from "vitest";

import { MY_BAR_SECTIONS, parseMyBarSection } from "./my-bar-section";

describe("parseMyBarSection (spec 0106 AC-4)", () => {
  it.each(MY_BAR_SECTIONS)("keeps the known section %s", (section) => {
    expect(parseMyBarSection(section)).toBe(section);
  });

  it.each([undefined, "", "popular", ["pantry"]])("falls back to ideas for %o", (param) => {
    expect(parseMyBarSection(param)).toBe("ideas");
  });
});
