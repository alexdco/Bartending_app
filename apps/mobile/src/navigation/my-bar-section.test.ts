import { describe, expect, it } from "vitest";

import { MY_BAR_SECTIONS, PANTRY_TABS, parseMyBarSection, parsePantryTab } from "./my-bar-section";

describe("parseMyBarSection (spec 0108 AC-1)", () => {
  it.each(MY_BAR_SECTIONS)("keeps the known section %s", (section) => {
    expect(parseMyBarSection(section)).toBe(section);
  });

  it.each([undefined, "", "popular", ["pantry"]])("falls back to the overview for %o", (param) => {
    expect(parseMyBarSection(param)).toBe("overview");
  });
});

describe("parsePantryTab (spec 0108 AC-3)", () => {
  it.each(PANTRY_TABS)("keeps the known tab %s", (tab) => {
    expect(parsePantryTab(tab)).toBe(tab);
  });

  it.each([undefined, "", "shelf", ["gear"]])("falls back to bottles for %o", (param) => {
    expect(parsePantryTab(param)).toBe("bottles");
  });
});
