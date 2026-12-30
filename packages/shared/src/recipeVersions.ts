// Save my version of a recipe (spec 0083). A version is a private snapshot of
// a recipe's lines and instructions, written only through the checked
// save_recipe_version function. Every function takes the caller's Supabase
// client; reads throw on error (TanStack Query surfaces them), writes return
// explicit results so the UI can name each expected failure.
// Spec: docs/specs/0083-save-my-recipe-version/index.md

import type { SupabaseClient } from "@supabase/supabase-js";
import { toAllergenList, type Allergen } from "./allergens";
import type { Database, Json } from "./database.types";
import { isIngredientCategory, type IngredientCategory } from "./ingredientCategory";
import { charLength } from "./learnArticles";
import { DEFAULT_LOCALE, type Locale } from "./locale";
import { mocktailLineKey, type MocktailVersion } from "./mocktailVersion";
import {
  toAbv,
  toVolumeRole,
  type RecipeDetail,
  type RecipeIngredientDetail,
  type VolumeRole,
} from "./recipes";
import {
  SUBMISSION_ALCOHOLIC_STATUSES,
  type SubmissionAlcoholicStatus,
  type SubmissionFormValues,
} from "./submissions/validation";
import { parseMeasure, toRecognizedUnit, validAmountMax, type RecognizedUnit } from "./units";

type Client = SupabaseClient<Database>;

// Limits (AC-3, AC-4) ------------------------------------------------------------------
// Each matches a check in supabase/migrations/20261205130000_save_my_recipe_version.sql
// and spec 0064 AC-2, so every version fits the submit form.

export const VERSION_NAME_MAX = 100;
export const VERSION_INSTRUCTIONS_MAX = 2000;
export const VERSION_LINES_MAX = 20;
export const VERSION_LINE_NAME_MAX = 80;
export const VERSION_MEASURE_MAX = 50;
/** Versions per user and recipe. */
export const VERSIONS_PER_RECIPE_MAX = 5;
/** Versions per user in total. */
export const VERSIONS_TOTAL_MAX = 100;

export const RECIPE_VERSION_ORIGINS = ["recipe_page", "mocktail", "substitution"] as const;
export type RecipeVersionOrigin = (typeof RECIPE_VERSION_ORIGINS)[number];

// Query keys (the same on both apps) -------------------------------------------------------

export const recipeVersionsQueryKeyPrefix = ["recipe-versions"] as const;
export const recipeVersionsQueryKey = (recipeId: string, locale: Locale, mocktailsOnly: boolean) =>
  ["recipe-versions", recipeId, locale, mocktailsOnly] as const;
export const recipeVersionQueryKeyPrefix = ["recipe-version"] as const;
export const recipeVersionQueryKey = (id: string, locale: Locale, mocktailsOnly: boolean) =>
  ["recipe-version", id, locale, mocktailsOnly] as const;
export const myRecipeVersionsQueryKeyPrefix = ["my-recipe-versions"] as const;
export const myRecipeVersionsQueryKey = (locale: Locale, mocktailsOnly: boolean) =>
  ["my-recipe-versions", locale, mocktailsOnly] as const;

// Types ---------------------------------------------------------------------------------------

export type VersionSubmissionStatus = "pending" | "approved" | "rejected";

/** AC-16: the newest submission made from a version (never its screening fields). */
export interface VersionSubmission {
  readonly id: string;
  readonly status: VersionSubmissionStatus;
  readonly rejectionReason: string | null;
  /** Set once approved. */
  readonly approvedRecipeId: string | null;
  /** Approved, but the recipe was removed from the catalog since (spec 0064 AC-6). */
  readonly approvedRecipeRemoved: boolean;
}

/** One saved line. A free text line has `ingredientId` null and no ingredient data. */
export interface RecipeVersionLine {
  readonly sortOrder: number;
  readonly ingredientId: string | null;
  /** Linked: the ingredient's name in the requested locale. Free text: the stored text. */
  readonly name: string;
  /** The text as saved (for a linked line, the name in the language it was written in). */
  readonly storedName: string;
  readonly measure: string | null;
  readonly amountValue: number | null;
  readonly amountMaxValue: number | null;
  readonly amountUnit: RecognizedUnit | null;
  readonly category: IngredientCategory | null;
  readonly isStaple: boolean;
  readonly allergens: readonly Allergen[] | null;
  readonly abv: number | null;
  readonly volumeRole: VolumeRole | null;
}

export interface RecipeVersion {
  readonly id: string;
  readonly name: string;
  readonly instructions: string;
  readonly origin: RecipeVersionOrigin;
  readonly createdAt: string;
  /**
   * The AC-18 concurrency token. Kept as the exact string Postgres sent:
   * a JS Date drops the microseconds and would make every save stale.
   */
  readonly updatedAt: string;
  /** AC-8: the original's content changed since the stored fingerprint. */
  readonly originalChanged: boolean;
  readonly lines: readonly RecipeVersionLine[];
  /** AC-16: the version's newest submission, null when none (or withdrawn). */
  readonly submission: VersionSubmission | null;
}

/** One version with what the standalone view, editor, and submit prefill need of its original. */
export interface RecipeVersionDetail extends RecipeVersion {
  /** Null once the original is hard deleted. */
  readonly recipeId: string | null;
  /** The original's English name at save, for "no longer available" (AC-9). */
  readonly originalName: string;
  /** False when the original is gone, hidden, or not mocktail safe in mocktails only mode. */
  readonly originalVisible: boolean;
  /** Translated name of the original while it exists, else null. */
  readonly originalDisplayName: string | null;
  readonly originalBaseName: string | null;
  readonly originalGlass: string | null;
  readonly originalAlcoholicStatus: string | null;
  readonly originalImageUrl: string | null;
  readonly mocktailSafe: boolean;
}

/** One row of My versions (AC-10). */
export interface MyRecipeVersion {
  readonly id: string;
  readonly name: string;
  readonly updatedAt: string;
  readonly recipeId: string | null;
  readonly originalVisible: boolean;
  /** Translated original name, or the stored English name once it is gone. */
  readonly originalDisplayName: string;
  readonly originalBaseName: string | null;
  readonly originalImageUrl: string | null;
  readonly submission: VersionSubmission | null;
}

// Editor draft -------------------------------------------------------------------------------

export interface VersionDraftLine {
  /** A stable React key for the row; never saved. */
  readonly key: string;
  /** Set only while the text is the picked suggestion's name (AC-2). */
  readonly ingredientId: string | null;
  readonly name: string;
  readonly measure: string;
}

export interface VersionDraft {
  readonly name: string;
  readonly instructions: string;
  readonly lines: readonly VersionDraftLine[];
}

export type VersionFieldError = "required" | "too_long";

export interface VersionLineErrors {
  readonly name?: VersionFieldError;
  readonly measure?: VersionFieldError;
}

export interface VersionDraftErrors {
  readonly name?: VersionFieldError;
  readonly instructions?: VersionFieldError;
  readonly lines?: "required" | "too_many";
  /** Indexed like `draft.lines`; only lines with an error have an entry. */
  readonly lineErrors: Readonly<Record<number, VersionLineErrors>>;
}

function fieldError(value: string, max: number): VersionFieldError | undefined {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return "required";
  }
  return charLength(trimmed) > max ? "too_long" : undefined;
}

/** AC-3: every limit, after trimming. An empty measure is allowed. */
export function validateVersionDraft(draft: VersionDraft): VersionDraftErrors {
  const lineErrors = draft.lines.reduce<Record<number, VersionLineErrors>>((acc, line, index) => {
    const name = fieldError(line.name, VERSION_LINE_NAME_MAX);
    const measure =
      line.measure.trim().length === 0 ? undefined : fieldError(line.measure, VERSION_MEASURE_MAX);
    return name || measure
      ? { ...acc, [index]: { ...(name ? { name } : {}), ...(measure ? { measure } : {}) } }
      : acc;
  }, {});
  const name = fieldError(draft.name, VERSION_NAME_MAX);
  const instructions = fieldError(draft.instructions, VERSION_INSTRUCTIONS_MAX);
  const lines =
    draft.lines.length === 0
      ? ("required" as const)
      : draft.lines.length > VERSION_LINES_MAX
        ? ("too_many" as const)
        : undefined;
  return {
    ...(name ? { name } : {}),
    ...(instructions ? { instructions } : {}),
    ...(lines ? { lines } : {}),
    lineErrors,
  };
}

export function hasVersionDraftErrors(errors: VersionDraftErrors): boolean {
  return (
    errors.name !== undefined ||
    errors.instructions !== undefined ||
    errors.lines !== undefined ||
    Object.keys(errors.lineErrors).length > 0
  );
}

/** One line as save_recipe_version takes it. */
export interface VersionSaveLine {
  readonly ingredient_id: string | null;
  readonly name: string;
  readonly measure: string | null;
  readonly amount_value: number | null;
  readonly amount_max_value: number | null;
  readonly amount_unit: RecognizedUnit | null;
}

/** AC-2, Value sourcing: amounts come from the shared `parseMeasure`, as recipe lines do. */
export function toVersionSaveLine(line: VersionDraftLine): VersionSaveLine {
  const measure = line.measure.trim();
  const parsed = measure.length > 0 ? parseMeasure(measure) : null;
  return {
    ingredient_id: line.ingredientId,
    name: line.name.trim(),
    measure: measure.length > 0 ? measure : null,
    amount_value: parsed?.value ?? null,
    amount_max_value: parsed ? validAmountMax(parsed.value, parsed.maxValue) : null,
    amount_unit: parsed?.unit ?? null,
  };
}

/** Whether two drafts would save the same content (the unsaved changes prompt, AC-5). */
export function versionDraftsEqual(a: VersionDraft, b: VersionDraft): boolean {
  return (
    a.name === b.name &&
    a.instructions === b.instructions &&
    a.lines.length === b.lines.length &&
    a.lines.every((line, index) => {
      const other = b.lines[index];
      return (
        other !== undefined &&
        line.ingredientId === other.ingredientId &&
        line.name === other.name &&
        line.measure === other.measure
      );
    })
  );
}

/** Cuts at a code point limit. Only the name prefill is ever cut (AC-3). */
function clampName(value: string): string {
  const chars = [...value.trim()];
  return chars.length > VERSION_NAME_MAX
    ? chars.slice(0, VERSION_NAME_MAX).join("").trim()
    : chars.join("");
}

/**
 * AC-1: the editor prefill from the recipe as the page shows it. `name` is
 * the already translated "My {recipe}". Over limit content is kept so the
 * editor shows its field errors; only the name is cut.
 */
export function versionDraftFromRecipe(
  recipe: Pick<RecipeDetail, "instructions" | "ingredients">,
  name: string,
): VersionDraft {
  return {
    name: clampName(name),
    instructions: recipe.instructions ?? "",
    lines: recipe.ingredients.map((line, index) => ({
      key: `line-${index}`,
      ingredientId: line.ingredientId,
      name: line.name,
      measure: line.measure ?? "",
    })),
  };
}

/** Up to 2 decimals, no trailing zeros, always a dot: text parseMeasure reads back. */
function plainNumber(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/**
 * An amount as measure text that `parseMeasure` reads back to the same
 * value, range, and unit ("1.5 oz", "1-1.5 oz", "2 dash"; a bare number for
 * `each`). Null when there is no amount.
 */
export function amountMeasureText(
  amountValue: number | null,
  amountMaxValue: number | null,
  amountUnit: RecognizedUnit | null,
): string | null {
  if (amountValue === null || amountUnit === null || !(amountValue > 0)) {
    return null;
  }
  const max = validAmountMax(amountValue, amountMaxValue);
  const low = plainNumber(amountValue);
  const high = max === null ? null : plainNumber(max);
  const amount = high === null || high === low ? low : `${low}-${high}`;
  return amountUnit === "each" ? amount : `${amount} ${amountUnit}`;
}

/**
 * A line's measure after a swap with `ratio` (AC-11, AC-12): the original
 * text when the ratio is 1 or the amount doesn't parse, else the scaled
 * amount in the line's own unit.
 */
export function swappedMeasureText(
  line: Pick<RecipeIngredientDetail, "measure" | "amountValue" | "amountMaxValue" | "amountUnit">,
  ratio: number,
): string {
  const scaled =
    ratio === 1 || line.amountValue === null
      ? null
      : amountMeasureText(
          line.amountValue * ratio,
          line.amountMaxValue === null ? null : line.amountMaxValue * ratio,
          line.amountUnit,
        );
  return scaled ?? line.measure ?? "";
}

/**
 * AC-11: the prefill from the mocktail version as shown. Each swapped line
 * uses the selected swap (linked) and its adjusted amount; lines with no swap
 * keep the original. `name` is the translated "My {recipe} mocktail".
 */
export function versionDraftFromMocktail(
  recipe: Pick<RecipeDetail, "instructions" | "ingredients">,
  version: MocktailVersion,
  name: string,
): VersionDraft {
  const originals = new Map(recipe.ingredients.map((line) => [mocktailLineKey(line), line]));
  return {
    ...versionDraftFromRecipe(recipe, name),
    lines: version.lines.map((line, index) => {
      const original = originals.get(line.lineKey);
      if (line.kind !== "swapped" || original === undefined) {
        return {
          key: `line-${index}`,
          ingredientId: original?.ingredientId ?? line.ingredientId,
          name: original?.name ?? line.name,
          measure: original?.measure ?? line.measure ?? "",
        };
      }
      const ratio = line.alternatives.find((option) => option.selected)?.ratio ?? 1;
      return {
        key: `line-${index}`,
        ingredientId: line.ingredientId,
        name: line.name,
        measure: swappedMeasureText(original, ratio),
      };
    }),
  };
}

export interface VersionSwap {
  /** The 86'd ingredient: its first line in the recipe is swapped. */
  readonly originalIngredientId: string;
  readonly substituteIngredientId: string;
  /** Localized substitute name, as the banner shows it. */
  readonly substituteName: string;
  readonly ratio: number;
}

/**
 * AC-12: the original recipe with only the 86'd ingredient's first line
 * swapped. Null when the recipe has no such line (then the plain prefill
 * applies).
 */
export function versionDraftFromSwap(
  recipe: Pick<RecipeDetail, "instructions" | "ingredients">,
  swap: VersionSwap,
  name: string,
): VersionDraft | null {
  const index = recipe.ingredients.findIndex(
    (line) => line.ingredientId === swap.originalIngredientId,
  );
  const original = recipe.ingredients[index];
  if (original === undefined || !(swap.ratio > 0)) {
    return null;
  }
  const draft = versionDraftFromRecipe(recipe, name);
  return {
    ...draft,
    lines: draft.lines.map((line, i) =>
      i === index
        ? {
            ...line,
            ingredientId: swap.substituteIngredientId,
            name: swap.substituteName,
            measure: swappedMeasureText(original, swap.ratio),
          }
        : line,
    ),
  };
}

/** The editor content of a saved version (Edit, AC-5). */
export function versionDraftFromVersion(version: RecipeVersion): VersionDraft {
  return {
    name: version.name,
    instructions: version.instructions,
    lines: version.lines.map((line, index) => ({
      key: `line-${index}`,
      ingredientId: line.ingredientId,
      name: line.ingredientId === null ? line.storedName : line.name,
      measure: line.measure ?? "",
    })),
  };
}

/** AC-2: moves one line up (-1) or down (+1); out of range leaves the list as is. */
export function moveDraftLine(
  lines: readonly VersionDraftLine[],
  index: number,
  direction: -1 | 1,
): readonly VersionDraftLine[] {
  const target = index + direction;
  if (index < 0 || index >= lines.length || target < 0 || target >= lines.length) {
    return lines;
  }
  return lines.map((line, i) =>
    i === index ? lines[target]! : i === target ? lines[index]! : line,
  );
}

export interface IngredientSuggestion {
  readonly id: string;
  readonly name: string;
}

/**
 * AC-2: the line after its name is typed. Text equal (ignoring case and
 * surrounding spaces) to a shown suggestion links that ingredient; any other
 * text is free text, so editing a linked line drops its link.
 */
export function withTypedLineName(
  line: VersionDraftLine,
  name: string,
  suggestions: readonly IngredientSuggestion[],
): VersionDraftLine {
  const key = normalizeName(name);
  const match = key.length > 0 ? suggestions.find((s) => normalizeName(s.name) === key) : undefined;
  const keepLink =
    match === undefined && line.ingredientId !== null && normalizeName(line.name) === key;
  return {
    ...line,
    name,
    ingredientId: match ? match.id : keepLink ? line.ingredientId : null,
  };
}

// Diff (AC-6) ---------------------------------------------------------------------------------

export type VersionLineMark = "same" | "changed" | "added";

export interface VersionDiffLine {
  readonly line: RecipeVersionLine;
  readonly mark: VersionLineMark;
}

export interface VersionDiff {
  /** The version's lines in order, each with its mark. */
  readonly lines: readonly VersionDiffLine[];
  /** Original lines with no match, in the original's order. */
  readonly removed: readonly RecipeIngredientDetail[];
}

function normalizeName(name: string): string {
  return name.trim().toLocaleLowerCase();
}

function measureKey(measure: string | null): string {
  return (measure ?? "").trim();
}

/**
 * AC-6: pass 1 pairs each linked line with the first unpaired original line
 * of the same ingredient, and each free text line with the first unpaired
 * original line whose localized name is equal ignoring case and surrounding
 * spaces, both in order. Pass 2 pairs the leftovers by position. A pair
 * whose measure differs is changed; an unpaired version line is added; an
 * unpaired original line is removed.
 */
export function diffVersionLines(
  original: readonly RecipeIngredientDetail[],
  version: readonly RecipeVersionLine[],
): VersionDiff {
  const pass1 = version.reduce<readonly (number | null)[]>((pairs, line) => {
    const taken = new Set(pairs.filter((p): p is number => p !== null));
    const found = original.findIndex((candidate, index) =>
      taken.has(index)
        ? false
        : line.ingredientId !== null
          ? candidate.ingredientId === line.ingredientId
          : normalizeName(candidate.name) === normalizeName(line.name),
    );
    return [...pairs, found === -1 ? null : found];
  }, []);

  const paired = new Set(pass1.filter((p): p is number => p !== null));
  const leftoverOriginal = original.map((_, index) => index).filter((index) => !paired.has(index));
  const leftoverVersion = pass1
    .map((pair, index) => (pair === null ? index : null))
    .filter((index): index is number => index !== null);
  const positional = new Map(
    leftoverVersion.flatMap((versionIndex, i) => {
      const originalIndex = leftoverOriginal[i];
      return originalIndex === undefined ? [] : [[versionIndex, originalIndex] as const];
    }),
  );
  const pairs = pass1.map((pair, index) => pair ?? positional.get(index) ?? null);
  const used = new Set(pairs.filter((p): p is number => p !== null));

  return {
    lines: version.map((line, index) => {
      const pair = pairs[index];
      const match = pair === null || pair === undefined ? undefined : original[pair];
      const mark: VersionLineMark =
        match === undefined
          ? "added"
          : measureKey(match.measure) === measureKey(line.measure)
            ? "same"
            : "changed";
      return { line, mark };
    }),
    removed: original.filter((_, index) => !used.has(index)),
  };
}

// Adapters (AC-7) ------------------------------------------------------------------------------

/** A free text line's stand in id; never a real uuid, never sent anywhere. */
export function versionLineKey(line: Pick<RecipeVersionLine, "sortOrder">): string {
  return `version-line-${line.sortOrder}`;
}

/**
 * A version line in the recipe line shape, so the unit toggle, strength
 * estimate, and batch calculator compute from it unchanged. A free text line
 * has category and abv null, which the strength estimate treats as an
 * alcoholic line with no reviewed ABV (AC-7). No swaps: the mocktail switch
 * never runs on a version.
 */
export function versionLineToDetail(line: RecipeVersionLine): RecipeIngredientDetail {
  return {
    ingredientId: line.ingredientId ?? versionLineKey(line),
    name: line.name,
    measure: line.measure,
    sortOrder: line.sortOrder,
    amountValue: line.amountValue,
    amountMaxValue: line.amountMaxValue,
    amountUnit: line.amountUnit,
    category: line.category,
    isStaple: line.isStaple,
    allergens: line.allergens,
    swapsReviewed: false,
    naSwaps: [],
    // Spec 0111 AC-7: version lines get no home swaps.
    swaps: [],
    abv: line.abv,
    volumeRole: line.volumeRole,
    // Spec 0096 AC-4: the mark is a reviewed fact about a catalog line, never a version line.
    noMeasureReviewed: false,
  };
}

// Selection (AC-6) -----------------------------------------------------------------------------

/** The selected version for a `?version` value; an unknown id selects Original (null). */
export function selectVersion<T extends { readonly id: string }>(
  versions: readonly T[] | undefined,
  id: string | null | undefined,
): T | null {
  if (!id || !versions) {
    return null;
  }
  return versions.find((version) => version.id === id) ?? null;
}

export interface MyRecipeVersionGroup {
  /** The original's id, or the version id for a hard deleted original (each its own group). */
  readonly key: string;
  readonly recipeId: string | null;
  readonly originalDisplayName: string;
  /** False when every version's original is gone or hidden (AC-9). */
  readonly originalVisible: boolean;
  readonly versions: readonly MyRecipeVersion[];
}

/**
 * AC-10: versions grouped under their original. `versions` arrives newest
 * update first (fetch_my_recipe_versions order), so each group keeps that
 * order and groups follow their most recent update.
 */
export function groupMyRecipeVersions(
  versions: readonly MyRecipeVersion[],
): readonly MyRecipeVersionGroup[] {
  return versions.reduce<readonly MyRecipeVersionGroup[]>((groups, version) => {
    const key = version.recipeId ?? `version:${version.id}`;
    const existing = groups.find((group) => group.key === key);
    return existing
      ? groups.map((group) =>
          group === existing ? { ...group, versions: [...group.versions, version] } : group,
        )
      : [
          ...groups,
          {
            key,
            recipeId: version.recipeId,
            originalDisplayName: version.originalDisplayName,
            originalVisible: version.originalVisible,
            versions: [version],
          },
        ];
  }, []);
}

// Submit (AC-15, AC-16) -------------------------------------------------------------------------

/**
 * What the Submit slot shows for a version: none or published → Submit
 * (a new submission); pending → "Waiting for review"; rejected → "Submit
 * again", which reopens that submission's edit form.
 */
export type VersionSubmitAction =
  | { readonly kind: "submit" }
  | { readonly kind: "waiting" }
  | { readonly kind: "resubmit"; readonly submissionId: string };

export function versionSubmitAction(
  submission: VersionSubmission | null | undefined,
): VersionSubmitAction {
  if (submission?.status === "pending") {
    return { kind: "waiting" };
  }
  if (submission?.status === "rejected") {
    return { kind: "resubmit", submissionId: submission.id };
  }
  return { kind: "submit" };
}

const isSubmissionAlcoholicStatus = (value: string | null): value is SubmissionAlcoholicStatus =>
  value !== null && (SUBMISSION_ALCOHOLIC_STATUSES as readonly string[]).includes(value);

/**
 * AC-15: "Non alcoholic" when the version is mocktail safe (every line
 * linked, none alcoholic), else the original's status, else unknown.
 */
export function versionAlcoholicStatusPrefill(
  version: Pick<RecipeVersionDetail, "mocktailSafe" | "originalAlcoholicStatus">,
): SubmissionAlcoholicStatus {
  if (version.mocktailSafe) {
    return "non_alcoholic";
  }
  return isSubmissionAlcoholicStatus(version.originalAlcoholicStatus)
    ? version.originalAlcoholicStatus
    : "unknown";
}

/**
 * The version content a submission carries: name, lines, instructions.
 * "Submit again" (AC-16) puts these over a rejected submission's own values.
 */
export type VersionSubmissionContent = Pick<
  SubmissionFormValues,
  "name" | "ingredients" | "instructions"
>;

/**
 * AC-15, AC-16: the version's own content in the submit form's shape. A
 * linked line uses its ingredient's name in the current locale (the
 * submission's locale), a free text line its stored text.
 */
export function versionSubmissionContent(
  version: Pick<RecipeVersion, "name" | "lines" | "instructions">,
): VersionSubmissionContent {
  return {
    name: version.name,
    ingredients: version.lines.map((line) => ({
      name: line.ingredientId === null ? line.storedName : line.name,
      measure: line.measure ?? "",
    })),
    instructions: version.instructions,
  };
}

/** AC-15: a new submission's form, prefilled from the version and its original. */
export function submissionValuesFromVersion(version: RecipeVersionDetail): SubmissionFormValues {
  return {
    ...versionSubmissionContent(version),
    glass: version.originalGlass ?? "",
    alcoholicStatus: versionAlcoholicStatusPrefill(version),
    note: "",
    displayName: "",
  };
}

// Errors ---------------------------------------------------------------------------------------

export type RecipeVersionError =
  | "invalid_name"
  | "invalid_instructions"
  | "invalid_lines"
  | "invalid_line"
  | "recipe_not_found"
  | "recipe_cap"
  | "total_cap"
  | "stale"
  | "not_found"
  | "unknown";

export type RecipeVersionResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly error: RecipeVersionError;
      /** For `invalid_line`: the 0 based line index, when the database named one. */
      readonly lineIndex?: number;
      readonly cause?: unknown;
    };

const RAISED_ERRORS: ReadonlySet<string> = new Set<RecipeVersionError>([
  "invalid_name",
  "invalid_instructions",
  "invalid_lines",
  "invalid_line",
  "recipe_not_found",
  "recipe_cap",
  "total_cap",
  "stale",
  "not_found",
]);

interface ErrorLike {
  readonly code?: unknown;
  readonly message?: unknown;
  readonly details?: unknown;
}

/** Maps a Supabase/Postgres error to an expected failure; anything else is `unknown`. */
export function recipeVersionErrorFromPostgres(error: unknown): {
  readonly error: RecipeVersionError;
  readonly lineIndex?: number;
} {
  const { code, message, details } = (error ?? {}) as ErrorLike;
  const text = typeof message === "string" ? message.trim() : "";
  if (code !== "P0001" || !RAISED_ERRORS.has(text)) {
    return { error: "unknown" };
  }
  const index = typeof details === "string" ? Number(details) : NaN;
  return text === "invalid_line" && Number.isInteger(index)
    ? { error: "invalid_line", lineIndex: index }
    : { error: text as RecipeVersionError };
}

function failure<T>(error: unknown): RecipeVersionResult<T> {
  return { ok: false, ...recipeVersionErrorFromPostgres(error), cause: error };
}

// Row parsing ----------------------------------------------------------------------------------

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toNumberOrNull(value: unknown): number | null {
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) ? number : null;
}

function toOrigin(value: unknown): RecipeVersionOrigin {
  return (RECIPE_VERSION_ORIGINS as readonly unknown[]).includes(value)
    ? (value as RecipeVersionOrigin)
    : "recipe_page";
}

/** Runtime guard for the `lines` jsonb of the reads; drops malformed items, keeps order. */
export function parseVersionLines(value: Json | unknown): readonly RecipeVersionLine[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .flatMap((item: unknown): RecipeVersionLine[] => {
      if (!isRecord(item)) {
        return [];
      }
      const sortOrder = toNumberOrNull(item.sort_order);
      const name = typeof item.name === "string" ? item.name : null;
      if (sortOrder === null || name === null) {
        return [];
      }
      const amountValue = toNumberOrNull(item.amount_value);
      const category =
        typeof item.category === "string" && isIngredientCategory(item.category)
          ? item.category
          : null;
      return [
        {
          sortOrder,
          ingredientId: typeof item.ingredient_id === "string" ? item.ingredient_id : null,
          name,
          storedName: typeof item.stored_name === "string" ? item.stored_name : name,
          measure: typeof item.measure === "string" ? item.measure : null,
          amountValue,
          amountMaxValue: validAmountMax(amountValue, toNumberOrNull(item.amount_max_value)),
          amountUnit: toRecognizedUnit(item.amount_unit),
          category,
          isStaple: item.is_staple === true,
          allergens: toAllergenList(item.allergens),
          abv: toAbv(item.abv),
          volumeRole: toVolumeRole(item.volume_role),
        },
      ];
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

interface VersionRow {
  id: string;
  name: string;
  instructions: string;
  origin: string;
  created_at: string;
  updated_at: string;
  original_changed: boolean;
  lines: Json;
  submission: Json;
}

const SUBMISSION_STATUSES: readonly VersionSubmissionStatus[] = ["pending", "approved", "rejected"];

/** The `submission` jsonb of the version reads; null for anything malformed. */
export function parseVersionSubmission(value: Json | unknown): VersionSubmission | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const row = value as Record<string, unknown>;
  const status = row.status;
  if (
    typeof row.id !== "string" ||
    typeof status !== "string" ||
    !(SUBMISSION_STATUSES as readonly string[]).includes(status)
  ) {
    return null;
  }
  return {
    id: row.id,
    status: status as VersionSubmissionStatus,
    rejectionReason: typeof row.rejection_reason === "string" ? row.rejection_reason : null,
    approvedRecipeId: typeof row.approved_recipe_id === "string" ? row.approved_recipe_id : null,
    approvedRecipeRemoved: row.approved_recipe_removed === true,
  };
}

function toVersion(row: VersionRow): RecipeVersion {
  return {
    id: row.id,
    name: row.name,
    instructions: row.instructions,
    origin: toOrigin(row.origin),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    originalChanged: row.original_changed === true,
    lines: parseVersionLines(row.lines),
    submission: parseVersionSubmission(row.submission),
  };
}

// Reads ----------------------------------------------------------------------------------------

export interface VersionReadOptions {
  readonly locale?: Locale;
  readonly mocktailsOnly?: boolean;
}

/** AC-6: the caller's versions of one recipe, oldest first. Empty when none or not visible. */
export async function fetchRecipeVersions(
  client: Client,
  recipeId: string,
  { locale = DEFAULT_LOCALE, mocktailsOnly = false }: VersionReadOptions = {},
): Promise<readonly RecipeVersion[]> {
  const { data, error } = await client.rpc("fetch_recipe_versions", {
    p_recipe_id: recipeId,
    p_locale: locale,
    p_mocktails_only: mocktailsOnly,
  });
  if (error) {
    throw error;
  }
  return (data ?? []).map(toVersion);
}

/** AC-9, Edit: one version, or null when missing, not the caller's, or hidden by the mode. */
export async function fetchRecipeVersion(
  client: Client,
  id: string,
  { locale = DEFAULT_LOCALE, mocktailsOnly = false }: VersionReadOptions = {},
): Promise<RecipeVersionDetail | null> {
  const { data, error } = await client
    .rpc("fetch_recipe_version", {
      p_id: id,
      p_locale: locale,
      p_mocktails_only: mocktailsOnly,
    })
    .maybeSingle();
  if (error) {
    throw error;
  }
  if (!data) {
    return null;
  }
  return {
    ...toVersion(data),
    recipeId: data.recipe_id ?? null,
    originalName: data.original_name,
    originalVisible: data.original_visible === true,
    originalDisplayName: data.original_display_name ?? null,
    originalBaseName: data.original_base_name ?? null,
    originalGlass: data.original_glass ?? null,
    originalAlcoholicStatus: data.original_alcoholic_status ?? null,
    originalImageUrl: data.original_image_url ?? null,
    mocktailSafe: data.mocktail_safe === true,
  };
}

/** AC-10: every visible version, newest update first (at most 100). */
export async function fetchMyRecipeVersions(
  client: Client,
  { locale = DEFAULT_LOCALE, mocktailsOnly = false }: VersionReadOptions = {},
): Promise<readonly MyRecipeVersion[]> {
  const { data, error } = await client.rpc("fetch_my_recipe_versions", {
    p_locale: locale,
    p_mocktails_only: mocktailsOnly,
  });
  if (error) {
    throw error;
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    updatedAt: row.updated_at,
    recipeId: row.recipe_id ?? null,
    originalVisible: row.original_visible === true,
    originalDisplayName: row.original_display_name,
    originalBaseName: row.original_base_name ?? null,
    originalImageUrl: row.original_image_url ?? null,
    submission: parseVersionSubmission(row.submission),
  }));
}

// Writes ---------------------------------------------------------------------------------------

export interface SaveRecipeVersionInput {
  /** Generated by the client on create, so a retry cannot make two rows. */
  readonly id: string;
  /** Required on create, ignored on update. */
  readonly recipeId: string;
  readonly draft: VersionDraft;
  readonly origin: RecipeVersionOrigin;
  /** Null on create; the loaded `updatedAt` on update (AC-18). */
  readonly expectedUpdatedAt: string | null;
}

export interface SavedRecipeVersion {
  readonly id: string;
  readonly updatedAt: string;
}

/** AC-3 to AC-5, AC-18: create or update through the checked function. */
export async function saveRecipeVersion(
  client: Client,
  input: SaveRecipeVersionInput,
): Promise<RecipeVersionResult<SavedRecipeVersion>> {
  const { data, error } = await client.rpc("save_recipe_version", {
    p_id: input.id,
    p_recipe_id: input.recipeId,
    p_name: input.draft.name.trim(),
    p_instructions: input.draft.instructions.trim(),
    p_lines: input.draft.lines.map(toVersionSaveLine) as unknown as Json,
    p_origin: input.origin,
    // The generated Args type marks defaulted params optional, not nullable.
    ...(input.expectedUpdatedAt === null ? {} : { p_expected_updated_at: input.expectedUpdatedAt }),
  });
  if (error) {
    return failure(error);
  }
  if (!isRecord(data) || typeof data.id !== "string" || typeof data.updated_at !== "string") {
    return { ok: false, error: "unknown", cause: data };
  }
  return { ok: true, value: { id: data.id, updatedAt: data.updated_at } };
}

/** AC-14: zero rows deleted (already gone, or not the caller's) is `not_found`. */
export async function deleteRecipeVersion(
  client: Client,
  id: string,
): Promise<RecipeVersionResult<null>> {
  const { data, error } = await client.from("recipe_versions").delete().eq("id", id).select("id");
  if (error) {
    return failure(error);
  }
  return (data ?? []).length === 0 ? { ok: false, error: "not_found" } : { ok: true, value: null };
}

/** AC-8 Dismiss: stores the current fingerprint; `updated_at` is untouched. */
export async function acknowledgeRecipeVersionOriginal(
  client: Client,
  id: string,
): Promise<RecipeVersionResult<boolean>> {
  const { data, error } = await client.rpc("acknowledge_recipe_version_original", { p_id: id });
  if (error) {
    return failure(error);
  }
  return {
    ok: true,
    value: isRecord(data) && data.original_fingerprint_set === true,
  };
}
