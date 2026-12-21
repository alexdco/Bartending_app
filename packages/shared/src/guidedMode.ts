// Guided make it mode (spec 0103): the pure, shared logic behind the step by
// step screen on web and mobile. It turns a recipe (catalog, a saved version,
// or the caller's own submission) into a checklist of ingredients and the
// glass, then one step per screen cut out of the instructions it already
// serves. Nothing here does I/O; both apps render what it returns.
// Spec: docs/specs/0103-guided-make-it-mode/index.md

import {
  computeBatch,
  hasVolumeIngredient,
  validateServings,
  type BatchCount,
  type BatchIngredientInput,
} from "./batch";
import type { IngredientCategory } from "./ingredientCategory";
import { lineAmountText, localizedMeasure } from "./lineAmount";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "./locale";
import type { MocktailPicks } from "./mocktailVersion";
import { parseVersionQuery } from "./recipeVersionStart";
import type { RecipeVersionDetail } from "./recipeVersions";
import type { RecipeDetail, RecipeMethod } from "./recipes";
import type { MyRecipeSubmission } from "./submissions";
import {
  CONVERTIBLE_UNITS,
  parseMeasure,
  type ConvertibleUnit,
  type RecognizedUnit,
} from "./units";

// ---------------------------------------------------------------------------
// Sources: one shape for every recipe kind
// ---------------------------------------------------------------------------

export type GuidedKind = "recipe" | "submission";

/** One checklist line, whatever recipe kind it came from. */
export interface GuidedLine {
  /** `ing:{sortOrder}` for catalog and version lines, `ing:{index}` for submission lines. */
  readonly key: string;
  readonly name: string;
  /** The raw measure text, before any conversion (also the fingerprint input, AC-12). */
  readonly measure: string | null;
  readonly amountValue: number | null;
  readonly amountMaxValue: number | null;
  readonly amountUnit: RecognizedUnit | null;
  /** Null for submission lines and for unclassified ingredients. */
  readonly category: IngredientCategory | null;
}

export interface GuidedSource {
  readonly kind: GuidedKind;
  /** The catalog recipe id, or the submission id. */
  readonly id: string;
  readonly versionId: string | null;
  readonly name: string;
  readonly instructions: string;
  /** The language the instructions are written in (keyword tables, glossary). */
  readonly instructionsLanguage: Locale;
  readonly method: RecipeMethod | null;
  readonly straining: string | null;
  readonly glass: string | null;
  readonly lines: readonly GuidedLine[];
}

/** The checklist key of a catalog or version line. */
export function guidedLineKey(sortOrder: number): string {
  return `ing:${sortOrder}`;
}

/** The checklist key of the glass row. */
export const GUIDED_GLASS_KEY = "glass";

/**
 * A catalog recipe. Until spec 0084 adds `instructions_locale`, catalog text
 * is read as written in the UI locale (spec 0103 Value sourcing).
 */
export function guidedSourceFromRecipe(recipe: RecipeDetail, locale: Locale): GuidedSource {
  return {
    kind: "recipe",
    id: recipe.id,
    versionId: null,
    name: recipe.name,
    instructions: recipe.instructions,
    instructionsLanguage: locale,
    method: recipe.method,
    straining: recipe.straining,
    glass: recipe.glass,
    lines: recipe.ingredients.map((line) => ({
      key: guidedLineKey(line.sortOrder),
      name: line.name,
      measure: line.measure,
      amountValue: line.amountValue,
      amountMaxValue: line.amountMaxValue,
      amountUnit: line.amountUnit,
      category: line.category,
    })),
  };
}

/**
 * A saved version (AC-14): its own lines and instructions; glass, method,
 * and straining from its original's detail, or none when that read failed.
 */
export function guidedSourceFromVersion(
  version: RecipeVersionDetail,
  original: RecipeDetail | null,
  locale: Locale,
): GuidedSource {
  return {
    kind: "recipe",
    id: version.recipeId ?? original?.id ?? version.id,
    versionId: version.id,
    name: version.name,
    instructions: version.instructions,
    instructionsLanguage: locale,
    method: original?.method ?? null,
    straining: original?.straining ?? null,
    glass: original?.glass ?? null,
    lines: version.lines.map((line) => ({
      key: guidedLineKey(line.sortOrder),
      name: line.name,
      measure: line.measure,
      amountValue: line.amountValue,
      amountMaxValue: line.amountMaxValue,
      amountUnit: line.amountUnit,
      category: line.category,
    })),
  };
}

/**
 * The caller's own submission (AC-2): measures parsed through
 * `parseMeasure` so the unit toggle works; no method, so no timer.
 */
export function guidedSourceFromSubmission(submission: MyRecipeSubmission): GuidedSource {
  return {
    kind: "submission",
    id: submission.id,
    versionId: null,
    name: submission.name,
    instructions: submission.instructions,
    instructionsLanguage: isSupportedLocale(submission.locale) ? submission.locale : DEFAULT_LOCALE,
    method: null,
    straining: null,
    glass: submission.glass,
    lines: submission.ingredients.map((line, index) => {
      const parsed = parseMeasure(line.measure);
      return {
        key: guidedLineKey(index),
        name: line.name,
        measure: line.measure,
        amountValue: parsed?.value ?? null,
        amountMaxValue: parsed?.maxValue ?? null,
        amountUnit: parsed?.unit ?? null,
        category: null,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Steps (AC-5)
// ---------------------------------------------------------------------------

export type GuidedTimerMethod = "shake" | "stir";

export interface GuidedTimer {
  readonly method: GuidedTimerMethod;
  readonly seconds: number;
}

/** Which part of the composed fallback a step is; null for a step cut from the text. */
export type GuidedComposedRole = "add" | "method" | "straining" | "serve";

export interface GuidedStep {
  /** 1 based; index 0 is the checklist screen. */
  readonly index: number;
  readonly text: string;
  readonly composed: boolean;
  readonly composedRole: GuidedComposedRole | null;
  readonly timer: GuidedTimer | null;
}

export type GuidedVessel = "shaker" | "mixingGlass" | "glass";

/** The translated sentences of the composed fallback, supplied by each app. */
export interface GuidedComposedText {
  readonly addTo: (vessel: GuidedVessel) => string;
  /** Used when the method is unknown. */
  readonly combine: string;
  readonly method: (method: RecipeMethod) => string;
  readonly serveIn: (glass: string) => string;
}

/** Pieces shorter than this are merged into a neighbour (AC-5). */
export const GUIDED_MIN_PIECE_LENGTH = 12;
/** The same rule for text that is mostly Chinese, Japanese, or Korean. */
export const GUIDED_MIN_CJK_PIECE_LENGTH = 4;

const CJK_CHAR =
  /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff\u1100-\u11ff]/u;

/** Mostly Chinese, Japanese, or Korean: more than half its letters (punctuation and digits left out). */
export function isMostlyCjk(text: string): boolean {
  const chars = [...text].filter((char) => /\p{L}/u.test(char));
  if (chars.length === 0) return false;
  const cjk = chars.filter((char) => CJK_CHAR.test(char)).length;
  return cjk * 2 > chars.length;
}

/** Terminators that end a sentence only before a space or the end of the text. */
const SPACED_TERMINATORS = new Set([".", "!", "?", "।"]);
/** Full width terminators; CJK text puts no space after them, so they always end a sentence. */
const FULL_WIDTH_TERMINATORS = new Set(["。", "！", "？"]);

/**
 * Cuts one block into sentences. `.`, `!`, `?`, and `।` end a sentence only
 * before whitespace or the end, so "1.5 oz" never breaks; `。`, `！`, and `？`
 * always do.
 */
export function splitSentences(block: string): readonly string[] {
  const chars = [...block];
  const { sentences, current } = chars.reduce<{
    readonly sentences: readonly string[];
    readonly current: string;
  }>(
    (acc, char, index) => {
      const next = chars[index + 1];
      const current = acc.current + char;
      const ends =
        FULL_WIDTH_TERMINATORS.has(char) ||
        (SPACED_TERMINATORS.has(char) && (next === undefined || /\s/u.test(next)));
      return ends
        ? { sentences: [...acc.sentences, current], current: "" }
        : { sentences: acc.sentences, current };
    },
    { sentences: [], current: "" },
  );
  return [...sentences, current].map((piece) => piece.trim()).filter((piece) => piece !== "");
}

function isShortPiece(piece: string): boolean {
  const length = [...piece].length;
  return isMostlyCjk(piece)
    ? length < GUIDED_MIN_CJK_PIECE_LENGTH
    : length < GUIDED_MIN_PIECE_LENGTH;
}

function joinPieces(first: string, second: string): string {
  return isMostlyCjk(first) && isMostlyCjk(second) ? `${first}${second}` : `${first} ${second}`;
}

/**
 * Merges each too short piece into the step before it; a short first piece
 * goes into the next one instead (AC-5).
 */
export function mergeShortPieces(pieces: readonly string[]): readonly string[] {
  const { merged, carry } = pieces.reduce<{
    readonly merged: readonly string[];
    readonly carry: string | null;
  }>(
    (acc, piece) => {
      const withCarry = acc.carry === null ? piece : joinPieces(acc.carry, piece);
      if (!isShortPiece(piece)) {
        return { merged: [...acc.merged, withCarry], carry: null };
      }
      const last = acc.merged[acc.merged.length - 1];
      return last === undefined
        ? { merged: acc.merged, carry: withCarry }
        : { merged: [...acc.merged.slice(0, -1), joinPieces(last, withCarry)], carry: null };
    },
    { merged: [], carry: null },
  );
  return carry === null ? merged : [...merged, carry];
}

/** The instruction text cut into pieces: by line, else by sentence, then merged (AC-5). */
export function splitInstructions(instructions: string): readonly string[] {
  const lines = instructions
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const pieces = lines.length === 1 ? splitSentences(lines[0] ?? "") : lines;
  return mergeShortPieces(pieces);
}

const VESSEL_FOR_METHOD: Readonly<Record<RecipeMethod, GuidedVessel>> = {
  shake: "shaker",
  stir: "mixingGlass",
  build: "glass",
  blend: "glass",
  layer: "glass",
};

interface ComposedPiece {
  readonly role: GuidedComposedRole;
  readonly text: string;
}

function composedPieces(source: GuidedSource, text: GuidedComposedText): readonly ComposedPiece[] {
  const straining = source.straining?.trim() ?? "";
  const glass = source.glass?.trim() ?? "";
  const pieces: readonly (ComposedPiece | null)[] = [
    {
      role: "add",
      text: source.method === null ? text.combine : text.addTo(VESSEL_FOR_METHOD[source.method]),
    },
    source.method === null ? null : { role: "method", text: text.method(source.method) },
    straining === "" ? null : { role: "straining", text: straining },
    glass === "" ? null : { role: "serve", text: text.serveIn(glass) },
  ];
  return pieces.filter((piece): piece is ComposedPiece => piece !== null);
}

/**
 * The guided steps (AC-5): the served instructions cut into pieces, or the
 * composed fallback when that leaves fewer than 2. Always at least one step,
 * deterministic for the same input (the resume fingerprint depends on it).
 * Step text is never rewritten.
 */
export function buildGuidedSteps(
  source: GuidedSource,
  text: GuidedComposedText,
): readonly GuidedStep[] {
  const pieces = splitInstructions(source.instructions);
  if (pieces.length >= 2) {
    return pieces.map((piece, index) => ({
      index: index + 1,
      text: piece,
      composed: false,
      composedRole: null,
      timer: null,
    }));
  }
  return composedPieces(source, text).map((piece, index) => ({
    index: index + 1,
    text: piece.text,
    composed: true,
    composedRole: piece.role,
    timer: null,
  }));
}

// ---------------------------------------------------------------------------
// Checklist (AC-4)
// ---------------------------------------------------------------------------

export type GuidedChecklistRowKind = "ingredient" | "glass";

export interface GuidedChecklistRow {
  readonly key: string;
  readonly kind: GuidedChecklistRowKind;
  /** The ingredient name, or the glass name for the glass row. */
  readonly label: string;
  readonly displayAmount: string | null;
}

/**
 * Renders a scaled count with its plural word ("6 dashes"). The words live
 * in each app's message catalog, so the app supplies this.
 */
export type GuidedCountFormatter = (count: BatchCount) => string;

export interface GuidedChecklistOptions {
  readonly unit: ConvertibleUnit;
  /** 1 or more; above 1 every line scales with no dilution. */
  readonly servings: number;
  readonly locale: Locale;
  readonly formatCount: GuidedCountFormatter;
}

function batchInput(line: GuidedLine): BatchIngredientInput {
  return {
    ingredientId: line.key,
    name: line.name,
    measure: line.measure,
    amountValue: line.amountValue,
    amountMaxValue: line.amountMaxValue,
    amountUnit: line.amountUnit,
    category: line.category,
  };
}

function ingredientAmounts(
  lines: readonly GuidedLine[],
  { unit, servings, locale, formatCount }: GuidedChecklistOptions,
): readonly (string | null)[] {
  if (servings <= 1) {
    // As the page's ingredient list reads it in that unit.
    return lines.map((line) => lineAmountText(line, unit, locale));
  }
  // As the batch panel shows it with scope "everything", dilution "none",
  // and no part size: part lines and shooter shares keep their measure text,
  // counts carry no "≈" volume hint.
  const result = computeBatch(lines.map(batchInput), {
    servings,
    scope: "everything",
    unit,
    dilutionLevel: "none",
    locale,
  });
  return result.lines.map((line) => {
    if (line.state === "unscaled") return localizedMeasure(line, locale);
    if (line.count !== null) return formatCount(line.count);
    return line.displayAmount ?? localizedMeasure(line, locale);
  });
}

/** The "Get ready" rows: every ingredient line, then the glass when there is one. */
export function buildGuidedChecklist(
  lines: readonly GuidedLine[],
  glass: string | null,
  options: GuidedChecklistOptions,
): readonly GuidedChecklistRow[] {
  const amounts = ingredientAmounts(lines, options);
  const ingredientRows = lines.map((line, index): GuidedChecklistRow => ({
    key: line.key,
    kind: "ingredient",
    label: line.name,
    displayAmount: amounts[index] ?? null,
  }));
  const glassName = glass?.trim() ?? "";
  return glassName === ""
    ? ingredientRows
    : [
        ...ingredientRows,
        { key: GUIDED_GLASS_KEY, kind: "glass", label: glassName, displayAmount: null },
      ];
}

/** Whether the checklist shows the oz, ml, cl toggle: at least one volume line (spec 0035 AC-4). */
export function guidedHasUnitToggle(lines: readonly GuidedLine[]): boolean {
  return hasVolumeIngredient(lines);
}

/** Whether each step shows "Ingredients and amounts follow your checklist" (AC-6). */
export function guidedShowsChecklistHint(params: {
  readonly unit: ConvertibleUnit;
  readonly servings: number;
  readonly mocktail: boolean;
}): boolean {
  return params.unit !== "oz" || params.servings > 1 || params.mocktail;
}

// ---------------------------------------------------------------------------
// Params (AC-1)
// ---------------------------------------------------------------------------

/** At most this many mocktail picks travel in a guided link (AC-1). */
export const GUIDED_MAX_PICKS = 20;

export interface GuidedParams {
  readonly unit: ConvertibleUnit;
  /** 1 when absent or invalid. */
  readonly servings: number;
  readonly versionId: string | null;
  readonly mocktail: boolean;
  readonly picks: MocktailPicks;
}

type ParamValue = string | readonly string[] | undefined;

export type GuidedRawParams = Readonly<Record<string, ParamValue>>;

function firstParam(value: ParamValue): string | undefined {
  return typeof value === "string" ? value : value?.[0];
}

function isConvertibleUnit(value: string | undefined): value is ConvertibleUnit {
  return (CONVERTIBLE_UNITS as readonly string[]).includes(value ?? "");
}

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

/** `picks` as `lineKey:substituteId` pairs joined by commas, each half URI encoded. */
export function parseGuidedPicks(raw: string | undefined): MocktailPicks {
  if (raw === undefined || raw === "") return {};
  const entries = raw
    .split(",")
    .slice(0, GUIDED_MAX_PICKS)
    .flatMap((pair): (readonly [string, string])[] => {
      const parts = pair.split(":");
      if (parts.length !== 2) return [];
      const lineKey = safeDecode(parts[0] ?? "");
      const substituteId = safeDecode(parts[1] ?? "");
      return lineKey && substituteId ? [[lineKey, substituteId] as const] : [];
    });
  return Object.fromEntries(entries);
}

export function encodeGuidedPicks(picks: MocktailPicks): string {
  return Object.entries(picks)
    .slice(0, GUIDED_MAX_PICKS)
    .map(
      ([lineKey, substituteId]) =>
        `${encodeURIComponent(lineKey)}:${encodeURIComponent(substituteId)}`,
    )
    .join(",");
}

/** The guided route's query or route params, with bad values dropped (AC-1). */
export function parseGuidedParams(raw: GuidedRawParams): GuidedParams {
  const unit = firstParam(raw.unit);
  const servings = validateServings(firstParam(raw.servings) ?? "");
  const versionId = parseVersionQuery(firstParam(raw.version));
  // A version hides the mocktail switch, so mocktail is ignored with one (AC-14).
  const mocktail = versionId === null && firstParam(raw.mocktail) === "1";
  return {
    unit: isConvertibleUnit(unit) ? unit : "oz",
    servings: servings !== null && servings > 1 ? servings : 1,
    versionId,
    mocktail,
    picks: mocktail ? parseGuidedPicks(firstParam(raw.picks)) : {},
  };
}

/** The params the recipe page carries into guided mode, as a flat query (AC-1). */
export function guidedQuery(params: {
  readonly unit: ConvertibleUnit;
  readonly servings: number | null;
  readonly versionId?: string | null;
  readonly mocktail?: boolean;
  readonly picks?: MocktailPicks;
}): Readonly<Record<string, string>> {
  const picks = params.mocktail && params.picks ? encodeGuidedPicks(params.picks) : "";
  return {
    unit: params.unit,
    ...(params.servings !== null && params.servings > 1
      ? { servings: String(params.servings) }
      : {}),
    ...(params.versionId ? { version: params.versionId } : {}),
    ...(params.mocktail && !params.versionId ? { mocktail: "1" } : {}),
    ...(picks !== "" && !params.versionId ? { picks } : {}),
  };
}
