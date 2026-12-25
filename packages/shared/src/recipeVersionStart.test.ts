import { describe, expect, it } from "vitest";
import {
  editorStartOrigin,
  editorStartQuery,
  parseEditorStart,
  parseVersionQuery,
  RECIPE_START,
  type EditorStart,
} from "./recipeVersionStart";

const versionId = "5b1f0c2e-3d4a-4b5c-8d6e-7f8091a2b3c4";
const lime = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const soda = "1f2e3d4c-5b6a-4978-8695-a4b3c2d1e0f9";

describe("parseVersionQuery (spec 0083 AC-6)", () => {
  it("reads a uuid from a string or the first array item, lower cased", () => {
    expect(parseVersionQuery(versionId)).toBe(versionId);
    expect(parseVersionQuery(versionId.toUpperCase())).toBe(versionId);
    expect(parseVersionQuery([versionId, "other"])).toBe(versionId);
  });

  it("falls back to Original when absent or malformed", () => {
    expect(parseVersionQuery(undefined)).toBeNull();
    expect(parseVersionQuery("")).toBeNull();
    expect(parseVersionQuery("not-a-uuid")).toBeNull();
    expect(parseVersionQuery(`${versionId}x`)).toBeNull();
    expect(parseVersionQuery([])).toBeNull();
  });
});

describe("editorStartOrigin (spec 0083 AC-1, AC-11, AC-12)", () => {
  it("maps each start to the stored origin", () => {
    expect(editorStartOrigin(RECIPE_START)).toBe("recipe_page");
    expect(editorStartOrigin({ kind: "mocktail", picks: {} })).toBe("mocktail");
    expect(
      editorStartOrigin({
        kind: "swap",
        swap: {
          originalIngredientId: lime,
          substituteIngredientId: soda,
          substituteName: "Soda",
          ratio: 1,
        },
      }),
    ).toBe("substitution");
  });
});

describe("editorStartQuery and parseEditorStart (spec 0083 AC-11, AC-12)", () => {
  const roundTrip = (start: EditorStart) => parseEditorStart(editorStartQuery(start));

  it("the plain recipe start has no query", () => {
    expect(editorStartQuery(RECIPE_START)).toEqual({});
    expect(parseEditorStart({})).toEqual(RECIPE_START);
  });

  it("round trips mocktail picks", () => {
    const start: EditorStart = { kind: "mocktail", picks: { "0": lime, "3": soda } };
    expect(editorStartQuery(start)).toEqual({ from: "mocktail", picks: `0:${lime},3:${soda}` });
    expect(roundTrip(start)).toEqual(start);
  });

  it("drops malformed mocktail pairs but keeps the mocktail start", () => {
    expect(parseEditorStart({ from: "mocktail", picks: `x:${lime},1:nope,2:${soda},4` })).toEqual({
      kind: "mocktail",
      picks: { "2": soda },
    });
    expect(parseEditorStart({ from: "mocktail" })).toEqual({ kind: "mocktail", picks: {} });
  });

  it("round trips a swap", () => {
    const start: EditorStart = {
      kind: "swap",
      swap: {
        originalIngredientId: lime,
        substituteIngredientId: soda,
        substituteName: "Soda water",
        ratio: 1.5,
      },
    };
    expect(roundTrip(start)).toEqual(start);
  });

  it("trims and caps the substitute name at 80 characters", () => {
    const start = parseEditorStart({
      from: "swap",
      orig: lime,
      sub: soda,
      subName: `  ${"x".repeat(100)}  `,
      ratio: "2",
    });
    expect(start.kind === "swap" && start.swap.substituteName).toBe("x".repeat(80));
  });

  it("falls back to the plain recipe on a malformed swap", () => {
    const base = { from: "swap", orig: lime, sub: soda, subName: "Soda", ratio: "1" };
    expect(parseEditorStart({ ...base, orig: "bad" })).toEqual(RECIPE_START);
    expect(parseEditorStart({ ...base, sub: undefined })).toEqual(RECIPE_START);
    expect(parseEditorStart({ ...base, subName: "   " })).toEqual(RECIPE_START);
    expect(parseEditorStart({ ...base, ratio: "0" })).toEqual(RECIPE_START);
    expect(parseEditorStart({ ...base, ratio: "lots" })).toEqual(RECIPE_START);
    expect(parseEditorStart({ from: "elsewhere" })).toEqual(RECIPE_START);
  });
});
