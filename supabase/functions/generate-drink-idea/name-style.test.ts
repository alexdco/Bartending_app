import { describe, expect, it } from "vitest";
import { NAME_STYLES, nameStylePromptLine, pickNameStyle } from "./name-style";

const GUARD_WORDS: ReadonlySet<string> = new Set([
  "lime",
  "limes",
  "lemon",
  "lemons",
  "orange",
  "oranges",
  "mint",
  "cherry",
  "cherries",
  "apple",
  "apples",
  "berry",
  "berries",
  "coconut",
  "cocoa",
  "soda",
  "tonic",
  "cola",
  "gin",
  "vodka",
  "rum",
  "whiskey",
  "tequila",
  "brandy",
  "wine",
  "beer",
  "bitters",
  "syrup",
  "juice",
  "sugar",
  "honey",
  "coffee",
  "cream",
  "martini",
  "margarita",
  "mojito",
  "daiquiri",
  "spritz",
  "mule",
  "negroni",
  "sour",
  "fizz",
  "julep",
  "highball",
]);

const tokens = (phrase: string): readonly string[] =>
  phrase
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((token) => token !== "");

describe("NAME_STYLES", () => {
  it("holds 24 entries with unique kebab case ids and non empty phrases", () => {
    expect(NAME_STYLES).toHaveLength(24);
    expect(new Set(NAME_STYLES.map((style) => style.id)).size).toBe(24);
    NAME_STYLES.forEach((style) => {
      expect(style.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(style.phrase.trim()).not.toBe("");
    });
  });

  it("keeps the spec table order at both ends", () => {
    expect(NAME_STYLES[0].id).toBe("place");
    expect(NAME_STYLES[23].id).toBe("element");
  });

  it("never names an ingredient or a drink in any phrase", () => {
    NAME_STYLES.forEach((style) => {
      expect(tokens(style.phrase).filter((token) => GUARD_WORDS.has(token))).toEqual([]);
    });
  });

  it("matches whole tokens only, so peppermint is not mint", () => {
    expect(tokens("a peppermint field").some((token) => GUARD_WORDS.has(token))).toBe(false);
    expect(tokens("a mint field").some((token) => GUARD_WORDS.has(token))).toBe(true);
  });
});

describe("pickNameStyle", () => {
  it("maps 0 to the first style and 0.9999 to the last", () => {
    expect(pickNameStyle(() => 0)).toBe(NAME_STYLES[0]);
    expect(pickNameStyle(() => 0.9999)).toBe(NAME_STYLES[23]);
  });

  it("picks the style at floor(random * 24)", () => {
    expect(pickNameStyle(() => 0.5)).toBe(NAME_STYLES[12]);
  });

  it("clamps 1 to the last style and -1 or NaN to the first", () => {
    expect(pickNameStyle(() => 1)).toBe(NAME_STYLES[23]);
    expect(pickNameStyle(() => -1)).toBe(NAME_STYLES[0]);
    expect(pickNameStyle(() => Number.NaN)).toBe(NAME_STYLES[0]);
  });
});

describe("nameStylePromptLine", () => {
  it("holds the phrase and keeps every name rule in force", () => {
    const style = NAME_STYLES[4];
    const line = nameStylePromptLine(style);
    expect(line).toContain(style.phrase);
    expect(line).toContain("shapes the name only");
    expect(line).toContain("real cocktail's name");
  });

  it("returns the exact spec sentence", () => {
    expect(nameStylePromptLine({ id: "weather", phrase: "the weather or the sky" })).toBe(
      "For this idea only, draw the name from the weather or the sky. This shapes the name only: " +
        "do not change the ingredients, amounts, method, or steps to fit it, and every name rule " +
        "above still applies, so the name is never a real cocktail's name.",
    );
  });
});
