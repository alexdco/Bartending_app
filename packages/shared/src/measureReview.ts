// Pure validation for the reviewed measure file (spec 0096 AC-6, AC-7).
// list-measure-review.ts writes the file; apply-measure-review.ts checks it
// again and builds the apply_measure_review payload from it. Kept out of the
// index barrel: only those scripts use it.
// Spec: docs/specs/0096-strength-data-upkeep/index.md
import { z } from "zod/v4";
import { INGREDIENT_CATEGORIES } from "./ingredientCategory";
import { usableVolume } from "./strength";
import { parseMeasure, type ParsedMeasure } from "./units";

export const MEASURE_REVIEW_ACTIONS = ["measure", "noMeasure", "adminEdit"] as const;
export type MeasureReviewAction = (typeof MEASURE_REVIEW_ACTIONS)[number];

export const MeasureReviewRowSchema = z.object({
  recipeId: z.guid(),
  recipeName: z.string(),
  ingredientId: z.guid(),
  ingredientName: z.string(),
  category: z.enum(INGREDIENT_CATEGORIES),
  /** The stored measure when the file was listed; the apply refuses a line that changed since. */
  expectedMeasure: z.string().nullable(),
  /** Filled by you. Optional here so a missing one is reported per row, not as a schema error. */
  action: z.enum(MEASURE_REVIEW_ACTIONS).optional(),
  /** Required for `measure`, absent otherwise. */
  newMeasure: z.string().optional(),
  /** One line on why, required on every row. */
  reason: z.string().optional(),
  /** Required for `adminEdit`: what to fix by hand in the admin recipe editor. */
  note: z.string().optional(),
});

export type MeasureReviewRow = z.infer<typeof MeasureReviewRowSchema>;

/** The shape `apply_measure_review(fixes jsonb)` reads. */
export type MeasureReviewPayloadRow =
  | {
      readonly recipe_id: string;
      readonly ingredient_id: string;
      readonly expected_measure: string | null;
      readonly action: "measure";
      readonly measure: string;
      readonly amount_value: number;
      readonly amount_max_value: number | null;
      readonly amount_unit: string;
    }
  | {
      readonly recipe_id: string;
      readonly ingredient_id: string;
      readonly expected_measure: string | null;
      readonly action: "noMeasure";
    };

export type MeasureReviewValidation =
  | { readonly ok: true; readonly rows: readonly MeasureReviewRow[] }
  | { readonly ok: false; readonly errors: readonly string[] };

const isBlank = (value: string | undefined): boolean => value === undefined || value.trim() === "";

const pairKey = (row: MeasureReviewRow): string => `${row.recipeId}/${row.ingredientId}`;

/** The parse of a `measure` row's new text, only when it gives a usable volume. */
export function usableNewMeasure(newMeasure: string | undefined): ParsedMeasure | null {
  const parsed = parseMeasure(newMeasure);
  if (!parsed) {
    return null;
  }
  const volume = usableVolume({
    amountValue: parsed.value,
    amountMaxValue: parsed.maxValue,
    amountUnit: parsed.unit,
    category: "spirit",
    abv: null,
    volumeRole: null,
  });
  return volume === null ? null : parsed;
}

function rowErrors(row: MeasureReviewRow): readonly string[] {
  const label = `${row.recipeName} / ${row.ingredientName} (${pairKey(row)})`;
  if (row.action === undefined) {
    return [`${label}: no action`];
  }
  return [
    ...(isBlank(row.reason) ? [`${label}: reason is required`] : []),
    ...(row.action === "measure" && isBlank(row.newMeasure)
      ? [`${label}: a measure row needs a newMeasure`]
      : []),
    ...(row.action === "measure" && !isBlank(row.newMeasure) && !usableNewMeasure(row.newMeasure)
      ? [`${label}: newMeasure "${row.newMeasure}" does not give a usable volume`]
      : []),
    ...(row.action === "measure" && row.newMeasure === row.expectedMeasure
      ? [`${label}: newMeasure is the same as the current measure`]
      : []),
    ...(row.action !== "measure" && row.newMeasure !== undefined
      ? [`${label}: newMeasure is only for a measure row`]
      : []),
    ...(row.action === "adminEdit" && isBlank(row.note)
      ? [`${label}: an adminEdit row needs a note`]
      : []),
  ];
}

function duplicatePairErrors(rows: readonly MeasureReviewRow[]): readonly string[] {
  const keys = rows.map(pairKey);
  return [...new Set(keys.filter((key, index) => keys.indexOf(key) !== index))].map(
    (key) => `${key}: appears more than once`,
  );
}

/** Checks the whole file; any error rejects everything (AC-6). */
export function parseMeasureReviewFile(value: unknown): MeasureReviewValidation {
  const parsed = z.array(MeasureReviewRowSchema).safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    };
  }
  const errors = [...duplicatePairErrors(parsed.data), ...parsed.data.flatMap(rowErrors)];
  return errors.length > 0 ? { ok: false, errors } : { ok: true, rows: parsed.data };
}

/**
 * The RPC payload for validated rows (AC-7): amounts come from the shared
 * parseMeasure, never hand typed; adminEdit rows are left out.
 */
export function toMeasureReviewPayload(
  rows: readonly MeasureReviewRow[],
): readonly MeasureReviewPayloadRow[] {
  return rows.flatMap((row): MeasureReviewPayloadRow[] => {
    const base = {
      recipe_id: row.recipeId,
      ingredient_id: row.ingredientId,
      expected_measure: row.expectedMeasure,
    };
    if (row.action === "noMeasure") {
      return [{ ...base, action: "noMeasure" }];
    }
    if (row.action !== "measure" || row.newMeasure === undefined) {
      return [];
    }
    const parsed = usableNewMeasure(row.newMeasure);
    return parsed
      ? [
          {
            ...base,
            action: "measure",
            measure: row.newMeasure.trim(),
            amount_value: parsed.value,
            amount_max_value: parsed.maxValue,
            amount_unit: parsed.unit,
          },
        ]
      : [];
  });
}
