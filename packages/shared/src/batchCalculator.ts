// The standalone batch calculator (spec 0113): a batch with no recipe. You
// type ingredient rows (a catalog pick or any name), an amount, and a unit,
// and the rows feed the same computeBatch the recipe page uses, so the two
// calculators never disagree. Everything here is pure, except the one
// category read at the bottom; the apps own the UI, the search, and the
// device storage of the draft.
// Spec: docs/specs/0113-standalone-batch-calculator/index.md

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BATCH_SCOPES,
  BATCH_UNITS,
  DEFAULT_PART_SIZE,
  DILUTION_LEVELS,
  computeBatch,
  defaultDilutionFor,
  dilutionHintMethod,
  partSizeInputForUnit,
  partSizeUnitFor,
  validateCustomDilutionPercent,
  validatePartSize,
  validateServings,
  type BatchIngredientInput,
  type BatchResult,
  type BatchScope,
  type BatchUnit,
  type DilutionHintMethod,
  type DilutionLevel,
  type PartSizeUnit,
} from "./batch";
import type { Database } from "./database.types";
import {
  INGREDIENT_CATEGORIES,
  isAlcoholicCategory,
  isIngredientCategory,
  type IngredientCategory,
} from "./ingredientCategory";
import type { Locale } from "./locale";
import { RECIPE_METHODS, type RecipeMethod } from "./recipes";
import {
  RANGE_SEPARATOR,
  RECOGNIZED_UNITS,
  parseLeadingNumber,
  type RecognizedUnit,
} from "./units";

/** The device storage key of the one draft per device (spec 0113 AC-10). */
export const BATCH_CALCULATOR_DRAFT_KEY = "batch-calculator-draft";
export const BATCH_CALCULATOR_DRAFT_VERSION = 1;
/** "Add ingredient" is disabled at this many rows (AC-2). */
export const BATCH_CALCULATOR_MAX_ROWS = 30;
/** A custom ingredient name is 1 to 80 characters (AC-3). */
export const BATCH_CALCULATOR_NAME_MAX_LENGTH = 80;
/** The fixed id the dilution helpers take in place of a recipe id. */
export const BATCH_CALCULATOR_DILUTION_ID = "batch-calculator";
/** A new row's measure (AC-4). */
export const BATCH_CALCULATOR_DEFAULT_ROW_UNIT: RecognizedUnit = "oz";

export interface BatchCalculatorRow {
  readonly rowId: string;
  /** The text in the name field. */
  readonly name: string;
  /** Set only when the row was picked from search (AC-3). */
  readonly ingredientId: string | null;
  /** The type picked for a custom row; ignored while ingredientId is set (AC-8). */
  readonly customCategory: IngredientCategory | null;
  /** The raw amount text, read through parseBatchAmount. */
  readonly amount: string;
  readonly unit: RecognizedUnit;
}

export interface BatchCalculatorPartSize {
  readonly input: string;
  readonly unit: PartSizeUnit;
}

export interface BatchCalculatorDraft {
  readonly version: typeof BATCH_CALCULATOR_DRAFT_VERSION;
  /** 1 to 30 rows. */
  readonly rows: readonly BatchCalculatorRow[];
  /** The raw servings text, as the recipe panel keeps it. */
  readonly servings: string;
  readonly unit: BatchUnit;
  readonly scope: BatchScope;
  /** Rows you unchecked under the custom scope; every other row, new ones too, is checked (AC-9). */
  readonly customExcludedRowIds: readonly string[];
  readonly method: RecipeMethod | null;
  readonly dilutionLevel: DilutionLevel;
  /** True once you choose a level; stops the method default and its hint (AC-6). */
  readonly dilutionPicked: boolean;
  readonly customDilution: string;
  readonly partSize: BatchCalculatorPartSize;
}

// ---------------------------------------------------------------------------
// Draft changes (never mutated; every change returns a new draft)
// ---------------------------------------------------------------------------

export function emptyBatchCalculatorRow(rowId: string): BatchCalculatorRow {
  return {
    rowId,
    name: "",
    ingredientId: null,
    customCategory: null,
    amount: "",
    unit: BATCH_CALCULATOR_DEFAULT_ROW_UNIT,
  };
}

/** One empty row and the default controls (AC-2, also what "Clear all" resets to). */
export function emptyBatchCalculatorDraft(newRowId: string): BatchCalculatorDraft {
  return {
    version: BATCH_CALCULATOR_DRAFT_VERSION,
    rows: [emptyBatchCalculatorRow(newRowId)],
    servings: "",
    unit: "oz",
    scope: "everything",
    customExcludedRowIds: [],
    method: null,
    dilutionLevel: defaultDilutionFor(null),
    dilutionPicked: false,
    customDilution: "",
    partSize: { input: String(DEFAULT_PART_SIZE.oz), unit: "oz" },
  };
}

export function canAddRow(draft: BatchCalculatorDraft): boolean {
  return draft.rows.length < BATCH_CALCULATOR_MAX_ROWS;
}

/** Appends an empty row; at 30 rows it returns the same draft (AC-2). */
export function addRow(draft: BatchCalculatorDraft, newRowId: string): BatchCalculatorDraft {
  return canAddRow(draft)
    ? { ...draft, rows: [...draft.rows, emptyBatchCalculatorRow(newRowId)] }
    : draft;
}

/**
 * Removes a row and drops its id from the custom exclusions. Removing the
 * last row leaves one empty row, made with newRowId (AC-2).
 */
export function removeRow(
  draft: BatchCalculatorDraft,
  rowId: string,
  newRowId: string,
): BatchCalculatorDraft {
  const rows = draft.rows.filter((row) => row.rowId !== rowId);
  return {
    ...draft,
    rows: rows.length === 0 ? [emptyBatchCalculatorRow(newRowId)] : rows,
    customExcludedRowIds: draft.customExcludedRowIds.filter((id) => id !== rowId),
  };
}

export type BatchCalculatorRowChange = Partial<Omit<BatchCalculatorRow, "rowId">>;

export function updateRow(
  draft: BatchCalculatorDraft,
  rowId: string,
  change: BatchCalculatorRowChange,
): BatchCalculatorDraft {
  return {
    ...draft,
    rows: draft.rows.map((row) => (row.rowId === rowId ? { ...row, ...change } : row)),
  };
}

/** Typing in the name field: editing a linked row's text unlinks it back to custom (AC-3). */
export function editRowName(
  draft: BatchCalculatorDraft,
  rowId: string,
  name: string,
): BatchCalculatorDraft {
  return updateRow(draft, rowId, {
    name: name.slice(0, BATCH_CALCULATOR_NAME_MAX_LENGTH),
    ingredientId: null,
  });
}

/** Picking a search result links the row to that ingredient and its localized name (AC-3). */
export function linkRowIngredient(
  draft: BatchCalculatorDraft,
  rowId: string,
  ingredient: { readonly id: string; readonly name: string },
): BatchCalculatorDraft {
  return updateRow(draft, rowId, {
    name: ingredient.name.slice(0, BATCH_CALCULATOR_NAME_MAX_LENGTH),
    ingredientId: ingredient.id,
    customCategory: null,
  });
}

/** Leaving the name field without picking keeps a trimmed custom name (AC-3). */
export function commitRowName(draft: BatchCalculatorDraft, rowId: string): BatchCalculatorDraft {
  const row = draft.rows.find((candidate) => candidate.rowId === rowId);
  if (row === undefined || row.ingredientId !== null) {
    return draft;
  }
  const trimmed = row.name.trim();
  return trimmed === row.name ? draft : updateRow(draft, rowId, { name: trimmed });
}

/**
 * Sets the method. Until you pick a dilution yourself the level follows the
 * method's default; after that your level stays (AC-6).
 */
export function setDraftMethod(
  draft: BatchCalculatorDraft,
  method: RecipeMethod | null,
): BatchCalculatorDraft {
  return {
    ...draft,
    method,
    dilutionLevel: draft.dilutionPicked ? draft.dilutionLevel : defaultDilutionFor(method),
  };
}

export function pickDraftDilution(
  draft: BatchCalculatorDraft,
  level: DilutionLevel,
): BatchCalculatorDraft {
  return { ...draft, dilutionLevel: level, dilutionPicked: true };
}

/** The method hint below the dilution control, the recipe panel's rule (AC-6). */
export function draftDilutionHint(draft: BatchCalculatorDraft): DilutionHintMethod | null {
  return dilutionHintMethod({
    recipeId: BATCH_CALCULATOR_DILUTION_ID,
    method: draft.method,
    level: draft.dilutionLevel,
    picked: draft.dilutionPicked,
  });
}

/** Changes the output unit, converting the part size into the new unit family (AC-6). */
export function setDraftUnit(
  draft: BatchCalculatorDraft,
  unit: BatchUnit,
  locale: Locale,
): BatchCalculatorDraft {
  const partUnit = partSizeUnitFor(unit);
  return {
    ...draft,
    unit,
    partSize: {
      input: partSizeInputForUnit(draft.partSize.input, draft.partSize.unit, partUnit, locale),
      unit: partUnit,
    },
  };
}

/** Switching to the custom scope starts with every row checked, as the recipe panel does (AC-9). */
export function setDraftScope(
  draft: BatchCalculatorDraft,
  scope: BatchScope,
): BatchCalculatorDraft {
  return {
    ...draft,
    scope,
    customExcludedRowIds: scope === "custom" ? [] : draft.customExcludedRowIds,
  };
}

export function toggleCustomRow(draft: BatchCalculatorDraft, rowId: string): BatchCalculatorDraft {
  const excluded = draft.customExcludedRowIds.includes(rowId);
  return {
    ...draft,
    customExcludedRowIds: excluded
      ? draft.customExcludedRowIds.filter((id) => id !== rowId)
      : [...draft.customExcludedRowIds, rowId],
  };
}

// ---------------------------------------------------------------------------
// Mocktails only mode (AC-11)
// ---------------------------------------------------------------------------

/** The scopes shown: "alcohol only" is hidden in mocktails only mode. */
export function batchCalculatorScopes(mocktailsOnly: boolean): readonly BatchScope[] {
  return mocktailsOnly ? BATCH_SCOPES.filter((scope) => scope !== "alcohol_only") : BATCH_SCOPES;
}

/** A restored "alcohol only" scope runs as "everything" in mocktails only mode. */
export function effectiveBatchScope(scope: BatchScope, mocktailsOnly: boolean): BatchScope {
  return mocktailsOnly && scope === "alcohol_only" ? "everything" : scope;
}

/** The custom row type picker: no Spirit, Liqueur, or Wine & beer in mocktails only mode. */
export function customIngredientTypes(mocktailsOnly: boolean): readonly IngredientCategory[] {
  return mocktailsOnly
    ? INGREDIENT_CATEGORIES.filter((category) => !isAlcoholicCategory(category))
    : INGREDIENT_CATEGORIES;
}

// ---------------------------------------------------------------------------
// Amounts (AC-5)
// ---------------------------------------------------------------------------

export type BatchAmount =
  | { readonly ok: true; readonly value: number | null; readonly maxValue: number | null }
  | { readonly ok: false };

const INVALID_AMOUNT: BatchAmount = { ok: false };

/**
 * Reads a row's amount text (AC-5): a decimal with "." or "," ("1.5",
 * "1,5"), a fraction ("3/4", "1 1/2"), a fraction glyph ("½", "1½"), or a
 * range joined by "-", "–", or "to" ("2-3", "1/2 to 3/4"). "or" is not a
 * range here. The whole text must match with finite values above 0, and a
 * range's high end must be above its low end. Empty reads as no amount.
 */
export function parseBatchAmount(raw: string): BatchAmount {
  const text = raw.trim().replace(/,/g, ".");
  if (text === "") {
    return { ok: true, value: null, maxValue: null };
  }
  const low = parseLeadingNumber(text);
  if (low === null || !Number.isFinite(low.value) || low.value <= 0) {
    return INVALID_AMOUNT;
  }
  if (low.rest === "") {
    return { ok: true, value: low.value, maxValue: null };
  }
  const separator = RANGE_SEPARATOR.exec(low.rest);
  if (separator === null || /^or\b/i.test(separator[0])) {
    return INVALID_AMOUNT;
  }
  const high = parseLeadingNumber(low.rest.slice(separator[0].length));
  if (
    high === null ||
    high.rest !== "" ||
    !Number.isFinite(high.value) ||
    high.value <= low.value
  ) {
    return INVALID_AMOUNT;
  }
  return { ok: true, value: low.value, maxValue: high.value };
}

/** Whether the row's amount field shows its inline error: nonempty and not a valid amount. */
export function hasAmountError(row: Pick<BatchCalculatorRow, "amount">): boolean {
  return !parseBatchAmount(row.amount).ok;
}

// ---------------------------------------------------------------------------
// Rows into computeBatch (AC-7, AC-8, AC-9, AC-11, AC-14)
// ---------------------------------------------------------------------------

/** Catalog categories by ingredient id, read fresh (never stored in the draft). */
export type IngredientCategoryMap = ReadonlyMap<string, IngredientCategory | null>;

/** A catalog row's category comes from the catalog by id; a custom row's from its picked type (AC-8). */
export function rowCategory(
  row: Pick<BatchCalculatorRow, "ingredientId" | "customCategory">,
  categories: IngredientCategoryMap,
): IngredientCategory | null {
  return row.ingredientId === null
    ? row.customCategory
    : (categories.get(row.ingredientId) ?? null);
}

export interface BatchCalculatorInputs {
  /** Complete, valid rows; each ingredientId is its rowId, so duplicates never collide (AC-9). */
  readonly inputs: readonly BatchIngredientInput[];
  /**
   * Rows left out in mocktails only mode, for the row note (AC-11): alcoholic
   * rows, and catalog rows whose category isn't known yet.
   */
  readonly mocktailBlockedRowIds: ReadonlySet<string>;
}

/**
 * Turns rows into computeBatch inputs. Rows with an empty name, an empty
 * amount, or an invalid amount are dropped. In mocktails only mode a row
 * whose category is alcoholic (by catalog or picked type), or a catalog row
 * whose category isn't known yet, is dropped and reported back.
 */
export function toBatchInputs(
  rows: readonly BatchCalculatorRow[],
  categories: IngredientCategoryMap,
  mocktailsOnly: boolean,
): BatchCalculatorInputs {
  const complete = rows.flatMap((row) => {
    const name = row.name.trim();
    const amount = parseBatchAmount(row.amount);
    return name !== "" && amount.ok && amount.value !== null
      ? [{ row, name, value: amount.value, maxValue: amount.maxValue }]
      : [];
  });
  const withCategory = complete.map((entry) => ({
    ...entry,
    category: rowCategory(entry.row, categories),
  }));
  // The under age mode fails closed: a catalog row whose category isn't known
  // yet (still loading, offline, or the read failed) stays out until the read
  // says it isn't alcoholic. A catalog row whose category is known to be null
  // is in the map, so it is not held back.
  const isBlocked = ({ row, category }: (typeof withCategory)[number]) =>
    mocktailsOnly &&
    ((category !== null && isAlcoholicCategory(category)) ||
      (row.ingredientId !== null && !categories.has(row.ingredientId)));

  return {
    inputs: withCategory
      .filter((entry) => !isBlocked(entry))
      .map(({ row, name, value, maxValue, category }) => ({
        ingredientId: row.rowId,
        name,
        // The typed amount and unit, so an unscaled line still shows what you typed.
        measure: row.unit === "each" ? row.amount.trim() : `${row.amount.trim()} ${row.unit}`,
        amountValue: value,
        amountMaxValue: maxValue,
        amountUnit: row.unit,
        category,
      })),
    mocktailBlockedRowIds: new Set(
      withCategory.filter((entry) => isBlocked(entry)).map((entry) => entry.row.rowId),
    ),
  };
}

/** Whether the "1 part =" size shows: a row uses `part` (AC-6). */
export function draftUsesParts(draft: Pick<BatchCalculatorDraft, "rows">): boolean {
  return draft.rows.some((row) => row.unit === "part");
}

/** Why there is no result, the first that applies in this order (AC-7). */
export type BatchCalculatorBlock = "servings" | "dilution" | "partSize" | "rows";

export interface BatchCalculatorEvaluation {
  /** Null while blocked; never a zero total (AC-7). */
  readonly result: BatchResult | null;
  readonly block: BatchCalculatorBlock | null;
  readonly servings: number | null;
  /** The dilution percent the result used, for the copy header (AC-12). */
  readonly dilutionPercent: number;
  /** The scope actually run, after the mocktails only fallback. */
  readonly scope: BatchScope;
  readonly mocktailBlockedRowIds: ReadonlySet<string>;
}

const FIXED_DILUTION_PERCENT: Readonly<Record<Exclude<DilutionLevel, "custom">, number>> = {
  none: 0,
  "15": 15,
  "20": 20,
  "25": 25,
};

/**
 * Runs a draft through computeBatch with the calculator's rules: the shared
 * validators gate the result in the AC-7 order, a restored "alcohol only"
 * scope runs as everything in mocktails only mode, every row not excluded is
 * checked under the custom scope, and plain counts always scale (AC-14).
 */
export function evaluateBatchCalculator(
  draft: BatchCalculatorDraft,
  categories: IngredientCategoryMap,
  { mocktailsOnly, locale }: { readonly mocktailsOnly: boolean; readonly locale: Locale },
): BatchCalculatorEvaluation {
  const { inputs, mocktailBlockedRowIds } = toBatchInputs(draft.rows, categories, mocktailsOnly);
  const scope = effectiveBatchScope(draft.scope, mocktailsOnly);
  const servings = validateServings(draft.servings);
  const customDilutionPercent =
    draft.dilutionLevel === "custom" ? validateCustomDilutionPercent(draft.customDilution) : null;
  const usesParts = draftUsesParts(draft);
  const partSizeValue = usesParts
    ? validatePartSize(draft.partSize.input, draft.partSize.unit)
    : null;

  const block: BatchCalculatorBlock | null =
    servings === null
      ? "servings"
      : draft.dilutionLevel === "custom" && customDilutionPercent === null
        ? "dilution"
        : usesParts && partSizeValue === null
          ? "partSize"
          : inputs.length === 0
            ? "rows"
            : null;

  const dilutionPercent =
    draft.dilutionLevel === "custom"
      ? (customDilutionPercent ?? 0)
      : FIXED_DILUTION_PERCENT[draft.dilutionLevel];
  const base = { servings, dilutionPercent, scope, mocktailBlockedRowIds };

  if (block !== null || servings === null) {
    return { ...base, result: null, block };
  }

  const excluded = new Set(draft.customExcludedRowIds);
  const result = computeBatch(inputs, {
    servings,
    scope,
    unit: draft.unit,
    dilutionLevel: draft.dilutionLevel,
    customDilutionPercent,
    customSelectedIds: new Set(
      draft.rows.map((row) => row.rowId).filter((rowId) => !excluded.has(rowId)),
    ),
    partSize: partSizeValue === null ? null : { value: partSizeValue, unit: draft.partSize.unit },
    locale,
    countsAlwaysScale: true,
  });
  return { ...base, result, block: null };
}

// ---------------------------------------------------------------------------
// Reading a stored draft (AC-10)
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function includes<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

function readRow(value: unknown): BatchCalculatorRow | null {
  if (!isRecord(value)) {
    return null;
  }
  const { rowId, name, ingredientId, customCategory, amount, unit } = value;
  const valid =
    typeof rowId === "string" &&
    rowId !== "" &&
    typeof name === "string" &&
    name.length <= BATCH_CALCULATOR_NAME_MAX_LENGTH &&
    (ingredientId === null || (typeof ingredientId === "string" && ingredientId !== "")) &&
    (customCategory === null ||
      (typeof customCategory === "string" && isIngredientCategory(customCategory))) &&
    typeof amount === "string" &&
    includes(RECOGNIZED_UNITS, unit);
  return valid
    ? {
        rowId,
        name,
        ingredientId,
        customCategory: customCategory as IngredientCategory | null,
        amount,
        unit,
      }
    : null;
}

/**
 * Reads the stored draft text. Bad JSON, an unknown version, or any invalid
 * field gives null, so the calculator opens empty without an error.
 */
export function readBatchCalculatorDraft(raw: string | null): BatchCalculatorDraft | null {
  if (raw === null) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || parsed.version !== BATCH_CALCULATOR_DRAFT_VERSION) {
    return null;
  }
  const {
    rows,
    servings,
    unit,
    scope,
    customExcludedRowIds,
    method,
    dilutionLevel,
    dilutionPicked,
    customDilution,
    partSize,
  } = parsed;

  if (!Array.isArray(rows) || rows.length < 1 || rows.length > BATCH_CALCULATOR_MAX_ROWS) {
    return null;
  }
  const readRows = rows.map(readRow);
  const validRows = readRows.filter((row): row is BatchCalculatorRow => row !== null);
  if (
    validRows.length !== readRows.length ||
    new Set(validRows.map((row) => row.rowId)).size !== validRows.length
  ) {
    return null;
  }

  const valid =
    typeof servings === "string" &&
    includes(BATCH_UNITS, unit) &&
    includes(BATCH_SCOPES, scope) &&
    Array.isArray(customExcludedRowIds) &&
    customExcludedRowIds.every((id) => typeof id === "string") &&
    (method === null || includes(RECIPE_METHODS, method)) &&
    includes(DILUTION_LEVELS, dilutionLevel) &&
    typeof dilutionPicked === "boolean" &&
    typeof customDilution === "string" &&
    isRecord(partSize) &&
    typeof partSize.input === "string" &&
    (partSize.unit === "oz" || partSize.unit === "ml");
  if (!valid) {
    return null;
  }

  const rowIds = new Set(validRows.map((row) => row.rowId));
  return {
    version: BATCH_CALCULATOR_DRAFT_VERSION,
    rows: validRows,
    servings,
    unit,
    scope,
    customExcludedRowIds: (customExcludedRowIds as string[]).filter((id) => rowIds.has(id)),
    method: method as RecipeMethod | null,
    dilutionLevel,
    dilutionPicked,
    customDilution,
    partSize: { input: partSize.input as string, unit: partSize.unit as PartSizeUnit },
  };
}

// ---------------------------------------------------------------------------
// The one read: catalog categories by id (AC-8)
// ---------------------------------------------------------------------------

/**
 * Reads `ingredients.category` for the linked rows. Open to guests (RLS
 * `ingredients_select using (true)`). A Supabase error is thrown so the
 * TanStack query errors and the rows show as uncategorized. An unknown
 * category string reads as null.
 */
export async function fetchIngredientCategories(
  client: SupabaseClient<Database>,
  ids: readonly string[],
): Promise<Map<string, IngredientCategory | null>> {
  if (ids.length === 0) {
    return new Map();
  }
  const { data, error } = await client
    .from("ingredients")
    .select("id, category")
    .in("id", [...ids]);
  if (error) {
    throw error;
  }
  return new Map(
    (data ?? []).map((row) => [
      row.id,
      row.category !== null && isIngredientCategory(row.category) ? row.category : null,
    ]),
  );
}
