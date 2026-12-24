import { describe, expect, it } from "vitest";

import { THEME_OPTIONS, toAppearanceOverride } from "./theme-preference";

describe("toAppearanceOverride", () => {
  it("passes an explicit light or dark choice through", () => {
    expect(toAppearanceOverride("light")).toBe("light");
    expect(toAppearanceOverride("dark")).toBe("dark");
  });

  it("maps system to unspecified so the OS scheme applies", () => {
    expect(toAppearanceOverride("system")).toBe("unspecified");
  });
});

describe("THEME_OPTIONS", () => {
  it("offers system first, then light and dark", () => {
    expect(THEME_OPTIONS).toEqual(["system", "light", "dark"]);
  });
});
