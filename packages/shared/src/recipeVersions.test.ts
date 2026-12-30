import { describe, expect, it } from "vitest";
import { buildMocktailVersion } from "./mocktailVersion";
import type { RecipeIngredientDetail } from "./recipes";
import { parseMeasure } from "./units";
import {
  amountMeasureText,
  diffVersionLines,
  groupMyRecipeVersions,
  swappedMeasureText,
  versionDraftFromMocktail,
  versionDraftFromSwap,
  hasVersionDraftErrors,
  moveDraftLine,
  parseVersionLines,
  recipeVersionErrorFromPostgres,
  selectVersion,
  toVersionSaveLine,
  validateVersionDraft,
  versionDraftFromRecipe,
  versionLineToDetail,
  versionDraftsEqual,
  withTypedLineName,
  type RecipeVersionLine,
  type VersionDraft,
  type VersionDraftLine,
} from "./recipeVersions";

const original = (
  ingredientId: string,
  name: string,
  measure: string | null,
  sortOrder: number,
): RecipeIngredientDetail => ({
  ingredientId,
  name,
  measure,
  sortOrder,
  amountValue: null,
  amountMaxValue: null,
  amountUnit: null,
  category: null,
  isStaple: false,
  allergens: null,
  swapsReviewed: false,
  swaps: [],
  naSwaps: [],
  abv: null,
  volumeRole: null,
  noMeasureReviewed: false,
});

const line = (
  ingredientId: string | null,
  name: string,
  measure: string | null,
  sortOrder: number,
): RecipeVersionLine => ({
  sortOrder,
  ingredientId,
  name,
  storedName: name,
  measure,
  amountValue: null,
  amountMaxValue: null,
  amountUnit: null,
  category: null,
  isStaple: false,
  allergens: null,
  abv: null,
  volumeRole: null,
});

const margarita = [
  original("tequila", "Tequila", "2 oz", 0),
  original("triple-sec", "Triple sec", "1 oz", 1),
  original("lime", "Lime juice", "1 oz", 2),
];

describe("diffVersionLines (spec 0083 AC-6)", () => {
  it("marks nothing for an identical copy", () => {
    const diff = diffVersionLines(margarita, [
      line("tequila", "Tequila", "2 oz", 0),
      line("triple-sec", "Triple sec", "1 oz", 1),
      line("lime", "Lime juice", "1 oz", 2),
    ]);
    expect(diff.lines.map((l) => l.mark)).toEqual(["same", "same", "same"]);
    expect(diff.removed).toEqual([]);
  });

  it("marks a changed measure, ignoring surrounding spaces", () => {
    const diff = diffVersionLines(margarita, [
      line("tequila", "Tequila", " 2 oz ", 0),
      line("triple-sec", "Triple sec", "0.5 oz", 1),
      line("lime", "Lime juice", "1 oz", 2),
    ]);
    expect(diff.lines.map((l) => l.mark)).toEqual(["same", "changed", "same"]);
  });

  it("does not mark other lines when one is inserted or moved", () => {
    const diff = diffVersionLines(margarita, [
      line("lime", "Lime juice", "1 oz", 0),
      line(null, "Chili tincture", "2 dashes", 1),
      line("tequila", "Tequila", "2 oz", 2),
      line("triple-sec", "Triple sec", "1 oz", 3),
    ]);
    expect(diff.lines.map((l) => l.mark)).toEqual(["same", "added", "same", "same"]);
    expect(diff.removed).toEqual([]);
  });

  it("pairs a swapped ingredient by position and lists nothing as removed", () => {
    const diff = diffVersionLines(margarita, [
      line("mezcal", "Mezcal", "2 oz", 0),
      line("triple-sec", "Triple sec", "1 oz", 1),
      line("lime", "Lime juice", "1 oz", 2),
    ]);
    expect(diff.lines.map((l) => l.mark)).toEqual(["same", "same", "same"]);
    expect(diff.removed).toEqual([]);
  });

  it("matches a free text line to an original line by name, ignoring case", () => {
    const diff = diffVersionLines(margarita, [line(null, "  lime JUICE ", "1.5 oz", 0)]);
    expect(diff.lines.map((l) => l.mark)).toEqual(["changed"]);
    expect(diff.removed.map((l) => l.name)).toEqual(["Tequila", "Triple sec"]);
  });

  it("pairs duplicate ingredients in order", () => {
    const doubled = [
      original("bitters", "Bitters", "1 dash", 0),
      original("bitters", "Bitters", "2 dashes", 1),
    ];
    const diff = diffVersionLines(doubled, [
      line("bitters", "Bitters", "1 dash", 0),
      line("bitters", "Bitters", "3 dashes", 1),
    ]);
    expect(diff.lines.map((l) => l.mark)).toEqual(["same", "changed"]);
  });

  it("lists removed lines in the original's order", () => {
    const diff = diffVersionLines(margarita, [line("triple-sec", "Triple sec", "1 oz", 0)]);
    expect(diff.removed.map((l) => l.ingredientId)).toEqual(["tequila", "lime"]);
  });
});

const draftLine = (
  name: string,
  measure = "",
  ingredientId: string | null = null,
): VersionDraftLine => ({
  key: name,
  ingredientId,
  name,
  measure,
});

const draft = (overrides: Partial<VersionDraft> = {}): VersionDraft => ({
  name: "Spicy Margarita",
  instructions: "Shake with ice.",
  lines: [draftLine("Tequila", "2 oz", "tequila")],
  ...overrides,
});

describe("validateVersionDraft (spec 0083 AC-3)", () => {
  it("accepts a valid draft with an empty measure", () => {
    const errors = validateVersionDraft(draft({ lines: [draftLine("Salt")] }));
    expect(hasVersionDraftErrors(errors)).toBe(false);
  });

  it("treats blank as empty after trimming", () => {
    const errors = validateVersionDraft(draft({ name: "   ", instructions: " \n " }));
    expect(errors.name).toBe("required");
    expect(errors.instructions).toBe("required");
  });

  it("checks lengths in code points", () => {
    expect(validateVersionDraft(draft({ name: "🍹".repeat(100) })).name).toBeUndefined();
    expect(validateVersionDraft(draft({ name: "a".repeat(101) })).name).toBe("too_long");
  });

  it("checks the line count and each line", () => {
    expect(validateVersionDraft(draft({ lines: [] })).lines).toBe("required");
    const many = Array.from({ length: 21 }, (_, i) => draftLine(`Line ${i}`));
    expect(validateVersionDraft(draft({ lines: many })).lines).toBe("too_many");
    const errors = validateVersionDraft(
      draft({ lines: [draftLine("ok"), draftLine("", "x".repeat(51))] }),
    );
    expect(errors.lineErrors).toEqual({ 1: { name: "required", measure: "too_long" } });
  });
});

describe("toVersionSaveLine (spec 0083 AC-2)", () => {
  it("parses the measure with parseMeasure", () => {
    expect(toVersionSaveLine(draftLine(" Tequila ", " 1 1/2 oz ", "tequila"))).toEqual({
      ingredient_id: "tequila",
      name: "Tequila",
      measure: "1 1/2 oz",
      amount_value: 1.5,
      amount_max_value: null,
      amount_unit: "oz",
    });
  });

  it("keeps a range and leaves an unparseable or empty measure without amounts", () => {
    expect(toVersionSaveLine(draftLine("Lime", "2-3 oz")).amount_max_value).toBe(3);
    expect(toVersionSaveLine(draftLine("Mint", "a handful"))).toMatchObject({
      measure: "a handful",
      amount_value: null,
      amount_unit: null,
    });
    expect(toVersionSaveLine(draftLine("Salt", "  ")).measure).toBeNull();
  });
});

describe("withTypedLineName (spec 0083 AC-2)", () => {
  const suggestions = [{ id: "mezcal", name: "Mezcal" }];

  it("links a picked suggestion", () => {
    expect(withTypedLineName(draftLine("Mez"), "Mezcal", suggestions).ingredientId).toBe("mezcal");
  });

  it("drops the link when a linked line's text is edited", () => {
    const linked = draftLine("Tequila", "2 oz", "tequila");
    expect(withTypedLineName(linked, "Tequila blanco", []).ingredientId).toBeNull();
  });

  it("keeps the link when only surrounding spaces change", () => {
    const linked = draftLine("Tequila", "2 oz", "tequila");
    expect(withTypedLineName(linked, "Tequila ", []).ingredientId).toBe("tequila");
  });
});

describe("drafts", () => {
  it("prefills from the recipe and cuts only the name", () => {
    const prefill = versionDraftFromRecipe(
      { instructions: "x".repeat(2500), ingredients: margarita },
      `My ${"a".repeat(120)}`,
    );
    expect([...prefill.name].length).toBe(100);
    expect(prefill.instructions.length).toBe(2500);
    expect(prefill.lines.map((l) => [l.ingredientId, l.name, l.measure])).toEqual([
      ["tequila", "Tequila", "2 oz"],
      ["triple-sec", "Triple sec", "1 oz"],
      ["lime", "Lime juice", "1 oz"],
    ]);
  });

  it("moves lines and ignores out of range moves", () => {
    const lines = [draftLine("a"), draftLine("b"), draftLine("c")];
    expect(moveDraftLine(lines, 2, -1).map((l) => l.name)).toEqual(["a", "c", "b"]);
    expect(moveDraftLine(lines, 0, -1)).toBe(lines);
  });

  it("compares drafts by content", () => {
    expect(versionDraftsEqual(draft(), draft())).toBe(true);
    expect(versionDraftsEqual(draft(), draft({ name: "Other" }))).toBe(false);
  });
});

describe("rows and adapters", () => {
  it("parses lines, sorts them, and drops malformed items", () => {
    const lines = parseVersionLines([
      { sort_order: 1, name: "Chili", ingredient_id: null, amount_value: "2", amount_unit: "dash" },
      { sort_order: 0, name: "Mezcal", ingredient_id: "mezcal", category: "spirit", abv: 40 },
      { name: "no order" },
      "junk",
    ]);
    expect(lines.map((l) => l.name)).toEqual(["Mezcal", "Chili"]);
    expect(lines[1]).toMatchObject({ ingredientId: null, amountValue: 2, amountUnit: "dash" });
    expect(lines[0]).toMatchObject({ category: "spirit", abv: 40 });
  });

  it("gives a free text line a stand in id and no ingredient data (AC-7)", () => {
    const detail = versionLineToDetail(line(null, "Chili tincture", "2 dashes", 3));
    expect(detail.ingredientId).toBe("version-line-3");
    expect(detail).toMatchObject({ category: null, abv: null, naSwaps: [] });
  });

  it("selects only a known version id", () => {
    const versions = [{ id: "a" }, { id: "b" }];
    expect(selectVersion(versions, "b")).toEqual({ id: "b" });
    expect(selectVersion(versions, "zzz")).toBeNull();
    expect(selectVersion(undefined, "a")).toBeNull();
  });
});

describe("recipeVersionErrorFromPostgres", () => {
  it("maps raised codes and the line index", () => {
    expect(recipeVersionErrorFromPostgres({ code: "P0001", message: "recipe_cap" })).toEqual({
      error: "recipe_cap",
    });
    expect(
      recipeVersionErrorFromPostgres({ code: "P0001", message: "invalid_line", details: "4" }),
    ).toEqual({ error: "invalid_line", lineIndex: 4 });
  });

  it("maps anything else to unknown", () => {
    expect(recipeVersionErrorFromPostgres({ code: "P0001", message: "made_it_limit" }).error).toBe(
      "unknown",
    );
    expect(recipeVersionErrorFromPostgres(new Error("network")).error).toBe("unknown");
  });
});

describe("swap prefills (spec 0083 AC-11, AC-12)", () => {
  const parsed = (
    ingredientId: string,
    name: string,
    measure: string,
    amountValue: number | null,
    amountUnit: RecipeIngredientDetail["amountUnit"],
    sortOrder: number,
  ): RecipeIngredientDetail => ({
    ...original(ingredientId, name, measure, sortOrder),
    amountValue,
    amountUnit,
  });
  const recipe = {
    instructions: "Shake.",
    ingredients: [
      parsed("tequila", "Tequila", "1 1/2 oz", 1.5, "oz", 0),
      parsed("lime", "Lime juice", "3/4 oz", 0.75, "oz", 1),
      parsed("salt", "Salt", "a pinch", null, null, 2),
    ],
  };

  it("formats amounts as text parseMeasure reads back", () => {
    expect(amountMeasureText(1.125, null, "oz")).toBe("1.13 oz");
    expect(amountMeasureText(1, 1.5, "oz")).toBe("1-1.5 oz");
    expect(amountMeasureText(3, null, "each")).toBe("3");
    expect(amountMeasureText(null, null, null)).toBeNull();
    for (const text of ["1.13 oz", "1-1.5 oz", "2 dash", "3"]) {
      expect(parseMeasure(text)).not.toBeNull();
    }
  });

  it("keeps the original text for ratio 1 or an unparsed amount", () => {
    expect(swappedMeasureText(recipe.ingredients[0]!, 1)).toBe("1 1/2 oz");
    expect(swappedMeasureText(recipe.ingredients[0]!, 2)).toBe("3 oz");
    expect(swappedMeasureText(recipe.ingredients[2]!, 2)).toBe("a pinch");
  });

  it("swaps only the 86'd line", () => {
    const draft = versionDraftFromSwap(
      recipe,
      {
        originalIngredientId: "tequila",
        substituteIngredientId: "mezcal",
        substituteName: "Mezcal",
        ratio: 1,
      },
      "My Margarita",
    );
    expect(draft?.lines.map((l) => [l.ingredientId, l.name, l.measure])).toEqual([
      ["mezcal", "Mezcal", "1 1/2 oz"],
      ["lime", "Lime juice", "3/4 oz"],
      ["salt", "Salt", "a pinch"],
    ]);
    expect(
      versionDraftFromSwap(
        recipe,
        { originalIngredientId: "gin", substituteIngredientId: "x", substituteName: "X", ratio: 1 },
        "n",
      ),
    ).toBeNull();
  });

  it("builds the mocktail prefill from the shown version", () => {
    const withSwap = {
      ...recipe,
      ingredients: recipe.ingredients.map((line, i) =>
        i === 0
          ? {
              ...line,
              category: "spirit" as const,
              swapsReviewed: true,
              swaps: [],
              naSwaps: [
                {
                  substituteIngredientId: "na-agave",
                  name: "Agave spirit (NA)",
                  ratio: 0.5,
                  note: null,
                  category: "other" as const,
                  allergens: [],
                },
              ],
            }
          : { ...line, category: "citrus" as const },
      ),
    };
    const version = buildMocktailVersion({ ingredients: withSwap.ingredients, picks: {} });
    const draft = versionDraftFromMocktail(withSwap, version, "My Margarita mocktail");
    expect(draft.name).toBe("My Margarita mocktail");
    expect(draft.instructions).toBe("Shake.");
    expect(draft.lines.map((l) => [l.ingredientId, l.measure])).toEqual([
      ["na-agave", "0.75 oz"],
      ["lime", "3/4 oz"],
      ["salt", "a pinch"],
    ]);
  });
});

describe("groupMyRecipeVersions (spec 0083 AC-10)", () => {
  const row = (id: string, recipeId: string | null, name = "Margarita") => ({
    id,
    name: id,
    updatedAt: "2026-12-05T10:00:00Z",
    recipeId,
    originalVisible: recipeId !== null,
    originalDisplayName: name,
    originalBaseName: name,
    originalImageUrl: null,
    submission: null,
  });

  it("groups by original in first appearance order and keeps each gone original apart", () => {
    const groups = groupMyRecipeVersions([
      row("a", "m"),
      row("b", "n", "Negroni"),
      row("c", "m"),
      row("d", null, "Old"),
      row("e", null, "Old"),
    ]);
    expect(groups.map((g) => [g.key, g.versions.map((v) => v.id)])).toEqual([
      ["m", ["a", "c"]],
      ["n", ["b"]],
      ["version:d", ["d"]],
      ["version:e", ["e"]],
    ]);
  });
});
