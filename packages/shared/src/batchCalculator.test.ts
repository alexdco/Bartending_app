import { describe, expect, it } from "vitest";
import { computeBatch } from "./batch";
import {
  BATCH_CALCULATOR_MAX_ROWS,
  addRow,
  batchCalculatorScopes,
  canAddRow,
  commitRowName,
  customIngredientTypes,
  draftDilutionHint,
  draftUsesParts,
  editRowName,
  emptyBatchCalculatorDraft,
  evaluateBatchCalculator,
  hasAmountError,
  linkRowIngredient,
  parseBatchAmount,
  pickDraftDilution,
  readBatchCalculatorDraft,
  removeRow,
  setDraftMethod,
  setDraftScope,
  setDraftUnit,
  toBatchInputs,
  toggleCustomRow,
  updateRow,
  type BatchCalculatorDraft,
  type BatchCalculatorRow,
  type IngredientCategoryMap,
} from "./batchCalculator";

const NO_CATEGORIES: IngredientCategoryMap = new Map();

function row(rowId: string, change: Partial<BatchCalculatorRow> = {}): BatchCalculatorRow {
  return {
    rowId,
    name: "",
    ingredientId: null,
    customCategory: null,
    amount: "",
    unit: "oz",
    ...change,
  };
}

function draftWith(
  rows: readonly BatchCalculatorRow[],
  change: Partial<BatchCalculatorDraft> = {},
): BatchCalculatorDraft {
  return { ...emptyBatchCalculatorDraft("unused"), rows, ...change };
}

function evaluate(
  draft: BatchCalculatorDraft,
  categories: IngredientCategoryMap = NO_CATEGORIES,
  mocktailsOnly = false,
) {
  return evaluateBatchCalculator(draft, categories, { mocktailsOnly, locale: "en" });
}

describe("parseBatchAmount (spec 0113 AC-5)", () => {
  it.each([
    ["1.5", 1.5, null],
    ["1,5", 1.5, null],
    ["3/4", 0.75, null],
    ["1 1/2", 1.5, null],
    ["½", 0.5, null],
    ["1½", 1.5, null],
    ["2-3", 2, 3],
    ["2 – 3", 2, 3],
    ["1/2 to 3/4", 0.5, 0.75],
    ["1,5-2,5", 1.5, 2.5],
    ["  2  ", 2, null],
  ])("reads %s", (raw, value, maxValue) => {
    expect(parseBatchAmount(raw)).toEqual({ ok: true, value, maxValue });
  });

  it("reads empty as no amount", () => {
    expect(parseBatchAmount("  ")).toEqual({ ok: true, value: null, maxValue: null });
  });

  it.each(["abc", "1/0", "2 oz", "0", "-1", "3-2", "2-2", "2 or 3", "1.", "2 3", "1-"])(
    "rejects %s",
    (raw) => {
      expect(parseBatchAmount(raw)).toEqual({ ok: false });
      expect(hasAmountError({ amount: raw })).toBe(true);
    },
  );
});

describe("row changes (AC-2, AC-3)", () => {
  it("opens with one empty row and the default controls", () => {
    const draft = emptyBatchCalculatorDraft("a");
    expect(draft.rows).toEqual([row("a")]);
    expect(draft).toMatchObject({
      servings: "",
      unit: "oz",
      scope: "everything",
      method: null,
      dilutionLevel: "none",
      dilutionPicked: false,
      partSize: { input: "1", unit: "oz" },
    });
  });

  it("stops adding at 30 rows and returns the same draft", () => {
    const full = Array.from({ length: BATCH_CALCULATOR_MAX_ROWS - 1 }).reduce<BatchCalculatorDraft>(
      (draft, _, index) => addRow(draft, `r${index}`),
      emptyBatchCalculatorDraft("first"),
    );
    expect(full.rows).toHaveLength(30);
    expect(canAddRow(full)).toBe(false);
    expect(addRow(full, "extra")).toBe(full);
  });

  it("leaves one empty row when the only row is removed", () => {
    const draft = updateRow(emptyBatchCalculatorDraft("a"), "a", { name: "Gin", amount: "2" });
    expect(removeRow(draft, "a", "b").rows).toEqual([row("b")]);
  });

  it("never mutates the draft it was given", () => {
    const draft = emptyBatchCalculatorDraft("a");
    const frozen = JSON.stringify(draft);
    addRow(draft, "b");
    updateRow(draft, "a", { amount: "2" });
    setDraftMethod(draft, "stir");
    expect(JSON.stringify(draft)).toBe(frozen);
  });

  it("links a pick, unlinks on edit, and trims a custom name on blur", () => {
    const linked = linkRowIngredient(emptyBatchCalculatorDraft("a"), "a", {
      id: "gin-id",
      name: "Gin",
    });
    expect(linked.rows[0]).toMatchObject({ name: "Gin", ingredientId: "gin-id" });
    expect(commitRowName(linked, "a")).toBe(linked);

    const edited = editRowName(linked, "a", "  Gin house blend ");
    expect(edited.rows[0]).toMatchObject({ ingredientId: null });
    expect(commitRowName(edited, "a").rows[0]?.name).toBe("Gin house blend");
  });

  it("caps a typed name at 80 characters", () => {
    const edited = editRowName(emptyBatchCalculatorDraft("a"), "a", "x".repeat(90));
    expect(edited.rows[0]?.name).toHaveLength(80);
  });
});

describe("controls (AC-6)", () => {
  it("follows the method default until a level is picked", () => {
    const stirred = setDraftMethod(emptyBatchCalculatorDraft("a"), "stir");
    expect(stirred.dilutionLevel).toBe("20");
    expect(draftDilutionHint(stirred)).toBe("stir");
    expect(setDraftMethod(stirred, "shake").dilutionLevel).toBe("25");

    const picked = pickDraftDilution(stirred, "15");
    expect(draftDilutionHint(picked)).toBeNull();
    expect(setDraftMethod(picked, "shake").dilutionLevel).toBe("15");
  });

  it("converts the part size with the output unit", () => {
    const ml = setDraftUnit(emptyBatchCalculatorDraft("a"), "ml", "en");
    expect(ml.partSize).toEqual({ input: "30", unit: "ml" });
    expect(setDraftUnit(ml, "cl", "en").partSize).toEqual({ input: "30", unit: "ml" });
    expect(setDraftUnit(ml, "oz", "fr").partSize).toEqual({ input: "1", unit: "oz" });
  });

  it("shows the part size only when a row uses part", () => {
    expect(draftUsesParts(draftWith([row("a")]))).toBe(false);
    expect(draftUsesParts(draftWith([row("a", { unit: "part" })]))).toBe(true);
  });
});

describe("evaluateBatchCalculator (AC-7)", () => {
  const happyRows = [
    row("gin", { name: "Gin", amount: "2", unit: "oz", customCategory: "spirit" }),
    row("lemon", { name: "Lemon juice", amount: "3/4", unit: "oz", customCategory: "citrus" }),
    row("bitters", { name: "Bitters", amount: "1-2", unit: "dash" }),
  ];

  it("matches computeBatch on the same lines (happy path)", () => {
    const draft = setDraftMethod(draftWith(happyRows, { servings: "10" }), "stir");
    const evaluation = evaluate(draft);

    const expected = computeBatch(
      [
        {
          ingredientId: "gin",
          name: "Gin",
          measure: "2 oz",
          amountValue: 2,
          amountMaxValue: null,
          amountUnit: "oz",
          category: "spirit",
        },
        {
          ingredientId: "lemon",
          name: "Lemon juice",
          measure: "3/4 oz",
          amountValue: 0.75,
          amountMaxValue: null,
          amountUnit: "oz",
          category: "citrus",
        },
        {
          ingredientId: "bitters",
          name: "Bitters",
          measure: "1-2 dash",
          amountValue: 1,
          amountMaxValue: 2,
          amountUnit: "dash",
          category: null,
        },
      ],
      { servings: 10, scope: "everything", unit: "oz", dilutionLevel: "20", locale: "en" },
    );
    expect(evaluation.block).toBeNull();
    expect(evaluation.result).toEqual(expected);
    expect(evaluation.dilutionPercent).toBe(20);
    expect(evaluation.result?.waterLine).not.toBeNull();
  });

  it("skips incomplete and invalid rows", () => {
    const { inputs } = toBatchInputs(
      [
        row("a", { name: "Gin", amount: "2" }),
        row("b", { name: "", amount: "1" }),
        row("c", { name: "Rum", amount: "" }),
        row("d", { name: "Vodka", amount: "abc" }),
        row("e", { name: "Tequila", amount: "1/0" }),
        row("f", { name: "Mezcal", amount: "3-2" }),
      ],
      NO_CATEGORIES,
      false,
    );
    expect(inputs.map((input) => input.ingredientId)).toEqual(["a"]);
  });

  it.each([
    ["servings", { servings: "" }],
    ["servings", { servings: "501" }],
    ["dilution", { servings: "10", dilutionLevel: "custom" as const, customDilution: "60" }],
    ["partSize", { servings: "10", partSize: { input: "9", unit: "oz" as const } }],
  ])("blocks on %s, in order, with no result", (block, change) => {
    const draft = draftWith([row("a", { name: "Gin", amount: "2", unit: "part" })], change);
    expect(evaluate(draft)).toMatchObject({ block, result: null });
  });

  it("blocks on rows when nothing is complete", () => {
    expect(evaluate(draftWith([row("a", { name: "Gin" })], { servings: "10" }))).toMatchObject({
      block: "rows",
      result: null,
    });
  });

  it("checks servings before the other blocks", () => {
    const draft = draftWith([row("a")], { dilutionLevel: "custom", customDilution: "x" });
    expect(evaluate(draft).block).toBe("servings");
  });
});

describe("categories and scopes (AC-8)", () => {
  const rows = [
    row("citrus", { name: "Lime", amount: "1", customCategory: "citrus" }),
    row("untyped", { name: "House cordial", amount: "1" }),
    row("catalog", { name: "Gin", amount: "2", ingredientId: "gin-id" }),
  ];
  const categories: IngredientCategoryMap = new Map([["gin-id", "spirit"]]);

  it("sorts a typed custom row, flags an untyped one, and uses the catalog category", () => {
    const { result } = evaluate(
      draftWith(rows, { servings: "2", scope: "except_citrus" }),
      categories,
    );
    const states = Object.fromEntries(
      result?.lines.map((line) => [line.ingredientId, line.state]) ?? [],
    );
    expect(states).toEqual({ citrus: "excluded", untyped: "uncategorized", catalog: "normal" });
  });

  it("ignores a picked type once the row is linked to the catalog", () => {
    const linked = row("x", {
      name: "Gin",
      amount: "2",
      ingredientId: "gin-id",
      customCategory: "citrus",
    });
    const { inputs } = toBatchInputs([linked], categories, false);
    expect(inputs[0]?.category).toBe("spirit");
  });

  it("reads a catalog row as uncategorized while its category is unknown", () => {
    const { inputs } = toBatchInputs([rows[2] as BatchCalculatorRow], NO_CATEGORIES, false);
    expect(inputs[0]?.category).toBeNull();
  });
});

describe("plain counts always scale (AC-14)", () => {
  it.each([["spirit" as const], ["liqueur" as const], [null]])(
    "scales 2 each of a %s row to 20 at 10 servings",
    (customCategory) => {
      const draft = draftWith(
        [row("a", { name: "Shot", amount: "2", unit: "each", customCategory })],
        {
          servings: "10",
        },
      );
      const line = evaluate(draft).result?.lines[0];
      expect(line?.state).not.toBe("unscaled");
      expect(line?.count).toEqual({ value: 20, maxValue: null, unit: "each" });
    },
  );

  it("leaves the recipe page shooter rule in place", () => {
    const result = computeBatch(
      [
        {
          ingredientId: "a",
          name: "Baileys",
          measure: "2",
          amountValue: 2,
          amountMaxValue: null,
          amountUnit: "each",
          category: "liqueur",
        },
      ],
      { servings: 10, scope: "everything", unit: "oz", dilutionLevel: "none", locale: "en" },
    );
    expect(result.lines[0]?.state).toBe("unscaled");
  });
});

describe("duplicates and the custom scope (AC-9)", () => {
  it("batches duplicate catalog rows on their own and checks rows added later", () => {
    const rows = [
      row("one", { name: "Gin", amount: "1", ingredientId: "gin-id" }),
      row("two", { name: "Gin", amount: "2", ingredientId: "gin-id" }),
    ];
    const custom = toggleCustomRow(
      setDraftScope(draftWith(rows, { servings: "1" }), "custom"),
      "one",
    );
    const withThird = updateRow(addRow(custom, "three"), "three", { name: "Rum", amount: "1" });
    const states = evaluate(withThird).result?.lines.map((line) => [line.ingredientId, line.state]);
    expect(states).toEqual([
      ["one", "excluded"],
      ["two", "normal"],
      ["three", "normal"],
    ]);
    expect(toggleCustomRow(custom, "one").customExcludedRowIds).toEqual([]);
  });

  it("drops a removed row from the exclusions", () => {
    const draft = toggleCustomRow(draftWith([row("a"), row("b")], { scope: "custom" }), "a");
    expect(removeRow(draft, "a", "new").customExcludedRowIds).toEqual([]);
  });

  it("resets the exclusions when switching to custom", () => {
    const draft = draftWith([row("a")], { scope: "everything", customExcludedRowIds: ["a"] });
    expect(setDraftScope(draft, "custom").customExcludedRowIds).toEqual([]);
  });
});

describe("mocktails only mode (AC-11)", () => {
  it("hides alcohol only and the alcoholic types", () => {
    expect(batchCalculatorScopes(true)).toEqual(["everything", "except_citrus", "custom"]);
    expect(batchCalculatorScopes(false)).toContain("alcohol_only");
    expect(customIngredientTypes(true)).toEqual(["citrus", "other"]);
    expect(customIngredientTypes(false)).toHaveLength(5);
  });

  it("runs a restored alcohol only scope as everything", () => {
    const draft = draftWith([row("a", { name: "Lime", amount: "1", customCategory: "citrus" })], {
      servings: "2",
      scope: "alcohol_only",
    });
    const evaluation = evaluate(draft, NO_CATEGORIES, true);
    expect(evaluation.scope).toBe("everything");
    expect(evaluation.result?.lines[0]?.state).toBe("normal");
  });

  it("leaves alcoholic rows out of the result and reports them", () => {
    const rows = [
      row("typed", { name: "Rum", amount: "2", customCategory: "spirit" }),
      row("catalog", { name: "Gin", amount: "2", ingredientId: "gin-id" }),
      row("lime", { name: "Lime", amount: "1", customCategory: "citrus" }),
    ];
    const evaluation = evaluate(
      draftWith(rows, { servings: "2" }),
      new Map([["gin-id", "spirit"]]),
      true,
    );
    expect([...evaluation.mocktailBlockedRowIds]).toEqual(["typed", "catalog"]);
    expect(evaluation.result?.lines.map((line) => line.ingredientId)).toEqual(["lime"]);
  });

  it("holds a catalog row out while its category isn't known yet (loading, offline, or a failed read)", () => {
    const rows = [
      row("catalog", { name: "Gin", amount: "2", ingredientId: "gin-id" }),
      row("lime", { name: "Lime", amount: "1", customCategory: "citrus" }),
    ];
    const evaluation = evaluate(draftWith(rows, { servings: "2" }), NO_CATEGORIES, true);
    expect([...evaluation.mocktailBlockedRowIds]).toEqual(["catalog"]);
    expect(evaluation.result?.lines.map((line) => line.ingredientId)).toEqual(["lime"]);
  });

  it("gives no result at all while the only row is a catalog row with an unknown category", () => {
    const rows = [row("catalog", { name: "Gin", amount: "2", ingredientId: "gin-id" })];
    const evaluation = evaluate(draftWith(rows, { servings: "2" }), NO_CATEGORIES, true);
    expect(evaluation.result).toBeNull();
    expect(evaluation.block).toBe("rows");
  });

  it("lets a catalog row in once its category is known not to be alcoholic", () => {
    const rows = [row("lime", { name: "Lime", amount: "1", ingredientId: "lime-id" })];
    const evaluation = evaluate(
      draftWith(rows, { servings: "2" }),
      new Map([["lime-id", "citrus"]]),
      true,
    );
    expect(evaluation.mocktailBlockedRowIds.size).toBe(0);
    expect(evaluation.result?.lines.map((line) => line.ingredientId)).toEqual(["lime"]);
  });

  it("lets a catalog row in when the catalog has no category for it (known null, not unknown)", () => {
    const rows = [row("syrup", { name: "Syrup", amount: "1", ingredientId: "syrup-id" })];
    const evaluation = evaluate(
      draftWith(rows, { servings: "2" }),
      new Map([["syrup-id", null]]),
      true,
    );
    expect(evaluation.mocktailBlockedRowIds.size).toBe(0);
    expect(evaluation.result?.lines).toHaveLength(1);
  });

  it("keeps an unknown category row in the result outside mocktails mode (AC-8 uncategorized)", () => {
    const rows = [row("catalog", { name: "Gin", amount: "2", ingredientId: "gin-id" })];
    const evaluation = evaluate(draftWith(rows, { servings: "2" }), NO_CATEGORIES, false);
    expect(evaluation.mocktailBlockedRowIds.size).toBe(0);
    expect(evaluation.result?.lines).toHaveLength(1);
  });
});

describe("readBatchCalculatorDraft (AC-10)", () => {
  const valid = draftWith([row("a", { name: "Gin", amount: "2" }), row("b")], {
    servings: "10",
    customExcludedRowIds: ["b", "gone"],
  });

  it("round trips a saved draft, dropping exclusions of rows that are gone", () => {
    expect(readBatchCalculatorDraft(JSON.stringify(valid))).toEqual({
      ...valid,
      customExcludedRowIds: ["b"],
    });
  });

  it.each([
    ["null", null],
    ["bad JSON", "{"],
    ["an array", "[]"],
    ["version 2", JSON.stringify({ ...valid, version: 2 })],
    ["no rows", JSON.stringify({ ...valid, rows: [] })],
    [
      "31 rows",
      JSON.stringify({ ...valid, rows: Array.from({ length: 31 }, (_, i) => row(`r${i}`)) }),
    ],
    ["duplicate row ids", JSON.stringify({ ...valid, rows: [row("a"), row("a")] })],
    ["an unknown unit", JSON.stringify({ ...valid, rows: [{ ...row("a"), unit: "bucket" }] })],
    [
      "an unknown category",
      JSON.stringify({ ...valid, rows: [{ ...row("a"), customCategory: "x" }] }),
    ],
    ["an unknown scope", JSON.stringify({ ...valid, scope: "all" })],
    ["an unknown method", JSON.stringify({ ...valid, method: "muddle" })],
    ["a bad part size", JSON.stringify({ ...valid, partSize: { input: "1", unit: "cl" } })],
  ])("discards %s", (_, raw) => {
    expect(readBatchCalculatorDraft(raw)).toBeNull();
  });
});
