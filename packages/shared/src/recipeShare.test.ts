import { describe, expect, it } from "vitest";
import {
  buildNativeSharePayload,
  buildRecipeShareUrl,
  isShareAbort,
  pickShareMethod,
  resolveMobileSiteUrl,
} from "./recipeShare";

const ID = "0b9f8a3e-4c1d-4e2f-9a8b-7c6d5e4f3a2b";
const negroni = { id: ID, name: "Negroni", baseName: "Negroni" };

// covers: AC-1, AC-5
describe("buildRecipeShareUrl", () => {
  it("builds the absolute canonical URL in English", () => {
    expect(buildRecipeShareUrl("https://example.com", "en", negroni)).toBe(
      `https://example.com/en/recipes/negroni-${ID}`,
    );
  });

  it("uses the localized name for the slug in French", () => {
    const recipe = { id: ID, name: "Café Royal", baseName: "Royal Coffee" };
    expect(buildRecipeShareUrl("https://example.com", "fr", recipe)).toBe(
      `https://example.com/fr/recipes/cafe-royal-${ID}`,
    );
  });

  it("falls back to the English name when the localized one can't be slugged (zh)", () => {
    const recipe = { id: ID, name: "内格罗尼", baseName: "Negroni" };
    expect(buildRecipeShareUrl("https://example.com", "zh", recipe)).toBe(
      `https://example.com/zh/recipes/negroni-${ID}`,
    );
  });

  it("trims trailing slashes on the site URL", () => {
    expect(buildRecipeShareUrl("https://example.com//", "es", negroni)).toBe(
      `https://example.com/es/recipes/negroni-${ID}`,
    );
  });
});

// covers: AC-5
describe("resolveMobileSiteUrl", () => {
  it("returns null when unset, empty, or only spaces", () => {
    expect(resolveMobileSiteUrl(undefined)).toBeNull();
    expect(resolveMobileSiteUrl("")).toBeNull();
    expect(resolveMobileSiteUrl("   ")).toBeNull();
  });

  it("trims spaces and trailing slashes", () => {
    expect(resolveMobileSiteUrl(" https://example.com/ ")).toBe("https://example.com");
  });
});

// covers: AC-1, AC-2, AC-4
describe("share decisions", () => {
  it("picks the sheet when the browser has one, else a copy", () => {
    expect(pickShareMethod(true)).toBe("native_sheet");
    expect(pickShareMethod(false)).toBe("copy_link");
  });

  it("recognizes only AbortError as a dismissal", () => {
    expect(isShareAbort(new DOMException("cancelled", "AbortError"))).toBe(true);
    expect(isShareAbort(new DOMException("denied", "NotAllowedError"))).toBe(false);
    expect(isShareAbort(new Error("boom"))).toBe(false);
    expect(isShareAbort(null)).toBe(false);
  });
});

// covers: AC-5
describe("buildNativeSharePayload", () => {
  it("shares the url on iOS", () => {
    expect(buildNativeSharePayload("ios", "Negroni", "https://x.test/r")).toEqual({
      title: "Negroni",
      url: "https://x.test/r",
    });
  });

  it("puts the name and url in the message on Android", () => {
    expect(buildNativeSharePayload("android", "Negroni", "https://x.test/r")).toEqual({
      title: "Negroni",
      message: "Negroni\nhttps://x.test/r",
    });
  });
});
