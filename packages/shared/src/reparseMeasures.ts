// Pure planning for the one time reparse of recipe_ingredients (spec 0035
// AC-9, spec 0054 AC-3): runs the shared parser over every row's measure
// and returns only the rows whose stored amount_value, amount_max_value, or
// amount_unit differ from the result,
// plus before/after counts. The I/O (paging reads, updates) lives in
// scripts/reparse-measures.ts. Kept out of the index barrel: only that
// script uses it.
// Each update also carries its measure, the stored amounts it replaces, and
// the spec 0096 AC-2 rule behind the new amounts, so the dry run can list
// every change in full (spec 0096 AC-3).
// Specs: docs/specs/0035-batch-calculator-correctness/index.md,
// docs/specs/0054-batch-calculator-v2/index.md,
// docs/specs/0096-strength-data-upkeep/index.md

import { parseMeasureWithRule, type MeasureRule } from "./units";

export interface StoredMeasureRow {
  recipe_id: string;
  ingredient_id: string;
  measure: string | null;
  amount_value: number | null;
  amount_max_value: number | null;
  amount_unit: string | null;
}

export interface MeasureUpdate {
  recipe_id: string;
  ingredient_id: string;
  amount_value: number | null;
  amount_max_value: number | null;
  amount_unit: string | null;
}

/** The stored amounts an update replaces. */
export type StoredAmounts = Pick<
  StoredMeasureRow,
  "amount_value" | "amount_max_value" | "amount_unit"
>;

/** An update plus what the dry run lists about it (spec 0096 AC-3). */
export interface ReparseChange extends MeasureUpdate {
  measure: string | null;
  previous: StoredAmounts;
  /** The spec 0096 AC-2 rule behind the new amounts; null for an earlier rule. */
  rule: MeasureRule | null;
}

export interface MeasureCounts {
  parsedLines: number;
  /** Parsed lines with a high end (spec 0054 AC-3). */
  rangeLines: number;
  linesPerUnit: Readonly<Record<string, number>>;
}

export interface ReparsePlan {
  updates: ReparseChange[];
  /**
   * The updates that turn a row into a plain count ("each"), listed in full
   * by the dry run so split errors ("2" + "–3 Dashes Worcestershire Sauce")
   * can be fixed before the live run (spec 0054 AC-3).
   */
  eachUpdates: ReparseChange[];
  before: MeasureCounts;
  after: MeasureCounts;
}

// Stored numerics round trip through JSON; a tiny tolerance keeps a rerun
// from flagging a value that only differs in its last binary digit.
const VALUE_TOLERANCE = 1e-9;

function sameValue(a: number | null, b: number | null): boolean {
  if (a === null || b === null) {
    return a === b;
  }
  return Math.abs(Number(a) - b) < VALUE_TOLERANCE;
}

function countMeasures(
  rows: readonly Pick<MeasureUpdate, "amount_value" | "amount_max_value" | "amount_unit">[],
): MeasureCounts {
  const parsed = rows.filter((row) => row.amount_value !== null && row.amount_unit !== null);
  const linesPerUnit = parsed.reduce<Record<string, number>>(
    (counts, row) => ({ ...counts, [row.amount_unit!]: (counts[row.amount_unit!] ?? 0) + 1 }),
    {},
  );
  const rangeLines = parsed.filter((row) => row.amount_max_value !== null).length;
  return { parsedLines: parsed.length, rangeLines, linesPerUnit };
}

/** Plans the reparse: a null or empty measure gives null for all three columns; unchanged rows are skipped. */
export function planReparse(rows: readonly StoredMeasureRow[]): ReparsePlan {
  const reparsed: ReparseChange[] = rows.map((row) => {
    const { parsed, rule } = parseMeasureWithRule(row.measure);
    return {
      recipe_id: row.recipe_id,
      ingredient_id: row.ingredient_id,
      amount_value: parsed?.value ?? null,
      amount_max_value: parsed?.maxValue ?? null,
      amount_unit: parsed?.unit ?? null,
      measure: row.measure,
      previous: {
        amount_value: row.amount_value,
        amount_max_value: row.amount_max_value,
        amount_unit: row.amount_unit,
      },
      rule,
    };
  });

  const updates = reparsed.filter(
    (next, index) =>
      !sameValue(rows[index].amount_value, next.amount_value) ||
      !sameValue(rows[index].amount_max_value, next.amount_max_value) ||
      rows[index].amount_unit !== next.amount_unit,
  );

  return {
    updates,
    eachUpdates: updates.filter((update) => update.amount_unit === "each"),
    before: countMeasures(rows),
    after: countMeasures(reparsed),
  };
}
