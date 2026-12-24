import { describe, expect, it } from "vitest";
import {
  parseMeasureReviewFile,
  toMeasureReviewPayload,
  type MeasureReviewRow,
} from "./measureReview";

const RECIPE = "c15ceb5c-b091-4823-a4bc-ecc7cf6744ba";
const CORONA = "d0c9ed36-b611-4ed1-8901-9221db3259ff";
const OTHER = "8256a9cf-123c-47c4-86ac-31e15c1e223b";

const row = (overrides: Partial<MeasureReviewRow>): MeasureReviewRow => ({
  recipeId: RECIPE,
  recipeName: "Buccaneer",
  ingredientId: CORONA,
  ingredientName: "Corona",
  category: "wine_beer",
  expectedMeasure: "1",
  action: "measure",
  newMeasure: "1 bottle (355 ml)",
  reason: "Corona bottle size",
  ...overrides,
});

const errorsOf = (rows: readonly unknown[]): readonly string[] => {
  const result = parseMeasureReviewFile(rows);
  return result.ok ? [] : result.errors;
};

describe("parseMeasureReviewFile (spec 0096 AC-6)", () => {
  it("accepts a filled measure, noMeasure, and adminEdit row", () => {
    const result = parseMeasureReviewFile([
      row({}),
      row({ ingredientId: OTHER, action: "noMeasure", newMeasure: undefined, reason: "melts" }),
      row({
        recipeId: OTHER,
        action: "adminEdit",
        newMeasure: undefined,
        note: "swap to Angostura Bitters, 4 drops",
      }),
    ]);
    expect(result.ok).toBe(true);
  });

  it("rejects a measure row whose newMeasure gives no usable volume", () => {
    expect(errorsOf([row({ newMeasure: "Top up" })])).toEqual([
      expect.stringContaining('"Top up" does not give a usable volume'),
    ]);
    expect(errorsOf([row({ newMeasure: "1 slice" })])).toHaveLength(1);
  });

  it("rejects a duplicate (recipe, ingredient) pair", () => {
    expect(errorsOf([row({}), row({})])).toEqual([`${RECIPE}/${CORONA}: appears more than once`]);
  });

  it("rejects a newMeasure equal to the current measure", () => {
    expect(
      errorsOf([row({ expectedMeasure: "1 bottle (355 ml)", newMeasure: "1 bottle (355 ml)" })]),
    ).toEqual([expect.stringContaining("same as the current measure")]);
  });

  it("rejects a missing reason, a missing adminEdit note, and a row with no action", () => {
    expect(errorsOf([row({ reason: " " })])).toEqual([expect.stringContaining("reason")]);
    expect(errorsOf([row({ action: "adminEdit", newMeasure: undefined })])).toEqual([
      expect.stringContaining("needs a note"),
    ]);
    expect(errorsOf([row({ action: undefined })])).toEqual([expect.stringContaining("no action")]);
  });

  it("rejects a newMeasure on a row that is not a measure row", () => {
    expect(errorsOf([row({ action: "noMeasure" })])).toEqual([
      expect.stringContaining("only for a measure row"),
    ]);
  });

  it("rejects a malformed file", () => {
    expect(parseMeasureReviewFile({}).ok).toBe(false);
    expect(parseMeasureReviewFile([{ ...row({}), recipeId: "nope" }]).ok).toBe(false);
  });
});

describe("toMeasureReviewPayload (spec 0096 AC-7)", () => {
  it("computes amounts with parseMeasure and leaves adminEdit rows out", () => {
    const payload = toMeasureReviewPayload([
      row({ newMeasure: " Top up (90 to 120 ml) " }),
      row({ ingredientId: OTHER, action: "noMeasure", newMeasure: undefined }),
      row({ recipeId: OTHER, action: "adminEdit", newMeasure: undefined, note: "fix" }),
    ]);
    expect(payload).toEqual([
      {
        recipe_id: RECIPE,
        ingredient_id: CORONA,
        expected_measure: "1",
        action: "measure",
        measure: "Top up (90 to 120 ml)",
        amount_value: 90,
        amount_max_value: 120,
        amount_unit: "ml",
      },
      { recipe_id: RECIPE, ingredient_id: OTHER, expected_measure: "1", action: "noMeasure" },
    ]);
  });
});
