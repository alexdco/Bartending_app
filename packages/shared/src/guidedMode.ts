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
import {
  GUIDED_RANGE_SYMBOLS,
  keywordPattern,
  keywordsWithEnglish,
  textHasKeyword,
} from "./guidedKeywords";
import type { IngredientCategory } from "./ingredientCategory";
import { lineAmountText, localizedMeasure } from "./lineAmount";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "./locale";
import type { MocktailPicks, MocktailVersion } from "./mocktailVersion";
import { parseVersionQuery } from "./recipeVersionStart";
import type { RecipeVersion } from "./recipeVersions";
import type { RecipeDetail, RecipeIngredientDetail, RecipeMethod } from "./recipes";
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
  /**
   * A mocktail line still holding alcohol (spec 0076): "No good swap" or
   * "Not checked yet". Absent or null otherwise.
   */
  readonly mocktailNote?: GuidedMocktailNote | null;
}

export type GuidedMocktailNote = "no_swap" | "not_checked";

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
 * What guided mode reads of a catalog recipe. The recipe page passes the
 * same fields, so it builds the same steps and fingerprint for "Continue
 * making" (AC-12).
 */
export type GuidedRecipeInput = Pick<
  RecipeDetail,
  "id" | "name" | "instructions" | "method" | "straining" | "glass" | "ingredients"
>;

/** What guided mode reads of a saved version: the switcher's list entry or the single read. */
export type GuidedVersionInput = Pick<RecipeVersion, "id" | "name" | "instructions" | "lines"> & {
  /** The original's id; the single read has it, the switcher's list does not. */
  readonly recipeId?: string | null;
};

type LineInput = Pick<
  RecipeIngredientDetail,
  "sortOrder" | "name" | "measure" | "amountValue" | "amountMaxValue" | "amountUnit" | "category"
>;

function lineFrom(line: LineInput, mocktailNote: GuidedMocktailNote | null = null): GuidedLine {
  return {
    key: guidedLineKey(line.sortOrder),
    name: line.name,
    measure: line.measure,
    amountValue: line.amountValue,
    amountMaxValue: line.amountMaxValue,
    amountUnit: line.amountUnit,
    category: line.category,
    mocktailNote,
  };
}

/**
 * A catalog recipe, or its mocktail version when one is given (AC-14): each
 * swapped line is its swap at the adjusted amount, and a line with no swap
 * keeps its name with the spec 0076 note. Until spec 0084 adds
 * `instructions_locale`, catalog text is read as written in the UI locale
 * (spec 0103 Value sourcing).
 */
export function guidedSourceFromRecipe(
  recipe: GuidedRecipeInput,
  locale: Locale,
  mocktail: MocktailVersion | null = null,
): GuidedSource {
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
    lines:
      mocktail === null
        ? recipe.ingredients.map((line) => lineFrom(line))
        : mocktail.lines.map((line) =>
            lineFrom(
              line,
              line.kind === "no_swap" || line.kind === "not_checked" ? line.kind : null,
            ),
          ),
  };
}

/**
 * A saved version (AC-14): its own lines and instructions; glass, method,
 * and straining from its original's detail, or none when that read failed.
 */
export function guidedSourceFromVersion(
  version: GuidedVersionInput,
  original: GuidedRecipeInput | null,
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
    lines: version.lines.map((line) => lineFrom(line)),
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
  const steps: readonly GuidedStep[] =
    pieces.length >= 2
      ? pieces.map((piece, index) => ({
          index: index + 1,
          text: piece,
          composed: false,
          composedRole: null,
          timer: null,
        }))
      : composedPieces(source, text).map((piece, index) => ({
          index: index + 1,
          text: piece.text,
          composed: true,
          composedRole: piece.role,
          timer: null,
        }));
  return withGuidedTimer(steps, source.method, source.instructionsLanguage);
}

// ---------------------------------------------------------------------------
// Timer placement and length (AC-8, AC-9)
// ---------------------------------------------------------------------------

/** The timer length when the text names none (AC-9). */
export const GUIDED_DEFAULT_SECONDS: Readonly<Record<GuidedTimerMethod, number>> = {
  shake: 12,
  stir: 30,
};
export const GUIDED_MIN_SECONDS = 3;
export const GUIDED_MAX_SECONDS = 120;

function timerMethod(method: RecipeMethod | null): GuidedTimerMethod | null {
  return method === "shake" || method === "stir" ? method : null;
}

/**
 * The 1 based index of the step that gets the timer, or null (AC-8). Only
 * for shake or stir: the composed method step; else the first step naming
 * the method; else the step before the first strain or pour step (step 1
 * when that is step 1); else step `ceil(total / 2)`. Never the checklist.
 */
export function findTimerStep(
  steps: readonly GuidedStep[],
  method: RecipeMethod | null,
  language: Locale,
): number | null {
  const timed = timerMethod(method);
  if (timed === null || steps.length === 0) return null;
  if (steps.some((step) => step.composed)) {
    return steps.find((step) => step.composedRole === "method")?.index ?? null;
  }
  const methodWords = keywordsWithEnglish(language, (keywords) => keywords[timed]);
  const named = steps.find((step) => textHasKeyword(step.text, methodWords));
  if (named) return named.index;
  const strainWords = keywordsWithEnglish(language, (keywords) => keywords.strainPour);
  const strain = steps.find((step) => textHasKeyword(step.text, strainWords));
  if (strain) return Math.max(1, strain.index - 1);
  return Math.ceil(steps.length / 2);
}

const NUMBER = String.raw`\d+(?:[.,]\d+)?`;

function secondsPattern(language: Locale): RegExp {
  const seconds = keywordsWithEnglish(language, (keywords) => keywords.seconds)
    // Longest first, so "seconds" wins over "s" and "秒钟" over "秒".
    .slice()
    .sort((a, b) => b.length - a.length);
  // The dashes and tildes need no escaping outside a character class.
  const separators = [
    ...GUIDED_RANGE_SYMBOLS,
    ...keywordsWithEnglish(language, (keywords) => keywords.rangeWords).map(keywordPattern),
  ];
  return new RegExp(
    `(?<![\\d.,])(${NUMBER})(?:\\s*(?:${separators.join("|")})\\s*(${NUMBER}))?\\s*(?:${seconds.map(keywordPattern).join("|")})`,
    "iu",
  );
}

function toNumber(text: string): number {
  return Number(text.replace(",", "."));
}

/**
 * The seconds a step's text names ("shake for 10–15 seconds" → 15), the top
 * of a range, clamped to 3 to 120; null when it names none (AC-9). Minutes
 * are not read.
 */
export function parseStepSeconds(text: string, language: Locale): number | null {
  const match = secondsPattern(language).exec(text.normalize("NFC"));
  if (!match?.[1]) return null;
  const top = Math.max(toNumber(match[1]), match[2] ? toNumber(match[2]) : 0);
  if (!Number.isFinite(top) || top <= 0) return null;
  return Math.min(GUIDED_MAX_SECONDS, Math.max(GUIDED_MIN_SECONDS, Math.round(top)));
}

/** The steps with the one timer put on its step (AC-8, AC-9). */
export function withGuidedTimer(
  steps: readonly GuidedStep[],
  method: RecipeMethod | null,
  language: Locale,
): readonly GuidedStep[] {
  const timed = timerMethod(method);
  const at = findTimerStep(steps, method, language);
  if (timed === null || at === null) return steps;
  const own = steps[at - 1];
  const after = steps[at];
  const seconds =
    (own ? parseStepSeconds(own.text, language) : null) ??
    (after ? parseStepSeconds(after.text, language) : null) ??
    GUIDED_DEFAULT_SECONDS[timed];
  return steps.map((step) =>
    step.index === at ? { ...step, timer: { method: timed, seconds } } : step,
  );
}

/** The step holding the timer, if any. */
export function guidedTimerStep(steps: readonly GuidedStep[]): GuidedStep | null {
  return steps.find((step) => step.timer !== null) ?? null;
}

// ---------------------------------------------------------------------------
// Timer state (AC-10): computed from a stored end time, so it stays right
// when the screen locks or the app goes to the background.
// ---------------------------------------------------------------------------

export type GuidedTimerState =
  | { readonly status: "idle" }
  | { readonly status: "running"; readonly endsAt: number }
  | { readonly status: "paused"; readonly remainingMs: number }
  | { readonly status: "done" };

export const GUIDED_TIMER_IDLE: GuidedTimerState = { status: "idle" };

/** Milliseconds left at `now`, never below 0. */
export function guidedTimerRemainingMs(
  state: GuidedTimerState,
  totalMs: number,
  now: number,
): number {
  switch (state.status) {
    case "idle":
      return totalMs;
    case "running":
      return Math.max(0, state.endsAt - now);
    case "paused":
      return state.remainingMs;
    case "done":
      return 0;
  }
}

/** Whole seconds left, rounded up, as the countdown shows them. */
export function guidedTimerSecondsLeft(
  state: GuidedTimerState,
  totalMs: number,
  now: number,
): number {
  return Math.ceil(guidedTimerRemainingMs(state, totalMs, now) / 1000);
}

/** One tap on the big button: start, pause, or resume. A done timer stays done. */
export function guidedTimerToggle(
  state: GuidedTimerState,
  totalMs: number,
  now: number,
): GuidedTimerState {
  switch (state.status) {
    case "idle":
      return { status: "running", endsAt: now + totalMs };
    case "paused":
      return { status: "running", endsAt: now + state.remainingMs };
    case "running":
      return { status: "paused", remainingMs: Math.max(0, state.endsAt - now) };
    case "done":
      return state;
  }
}

/** A running timer whose end time has passed becomes done; anything else is unchanged. */
export function guidedTimerTick(state: GuidedTimerState, now: number): GuidedTimerState {
  return state.status === "running" && now >= state.endsAt ? { status: "done" } : state;
}

/** How late a run out may be noticed and still count as "in front of you". */
export const GUIDED_TIMER_FRESH_MS = 1000;

/**
 * AC-10: vibrate only when zero passed while you were watching. Being in front
 * at the tick is not enough: timers pause in the background, so on coming back
 * the first, overdue tick sees the app already active; a run out noticed more
 * than a second late happened in the background and stays silent.
 */
export function guidedTimerShouldVibrate(
  state: GuidedTimerState,
  now: number,
  active: boolean,
): boolean {
  return (
    active &&
    state.status === "running" &&
    now >= state.endsAt &&
    now - state.endsAt <= GUIDED_TIMER_FRESH_MS
  );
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
  /** A mocktail line still holding alcohol (AC-14, spec 0076); null otherwise. */
  readonly mocktailNote: GuidedMocktailNote | null;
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
    mocktailNote: line.mocktailNote ?? null,
  }));
  const glassName = glass?.trim() ?? "";
  return glassName === ""
    ? ingredientRows
    : [
        ...ingredientRows,
        {
          key: GUIDED_GLASS_KEY,
          kind: "glass",
          label: glassName,
          displayAmount: null,
          mocktailNote: null,
        },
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

// ---------------------------------------------------------------------------
// Resume (AC-12): the device only state, never sent to the server
// ---------------------------------------------------------------------------

/** Entries older than this are dropped when read (AC-12). */
export const GUIDED_RESUME_MAX_AGE_MS = 2 * 60 * 60 * 1000;

export const GUIDED_RESUME_KEY_PREFIX = "guided:v1:";

export interface GuidedResumeKeyInput {
  readonly kind: GuidedKind;
  /** The catalog recipe id (also for a version), or the submission id. */
  readonly id: string;
  readonly versionId: string | null;
  readonly mocktail: boolean;
  readonly servings: number;
}

/** `guided:v1:{kind}:{id}:{versionId or none}:{mocktail ? 1 : 0}:{servings or 1}`. */
export function guidedResumeKey({
  kind,
  id,
  versionId,
  mocktail,
  servings,
}: GuidedResumeKeyInput): string {
  return `${GUIDED_RESUME_KEY_PREFIX}${kind}:${id}:${versionId ?? "none"}:${mocktail ? 1 : 0}:${
    servings > 1 ? servings : 1
  }`;
}

/** FNV 1a, 32 bit, as 8 hex digits. For change detection only, never security. */
export function fnv1a(text: string): string {
  const hash = [...new TextEncoder().encode(text)].reduce(
    (acc, byte) => Math.imul(acc ^ byte, 0x01000193) >>> 0,
    0x811c9dc5,
  );
  return hash.toString(16).padStart(8, "0");
}

/**
 * A short stable hash of what a saved place depends on: the step texts, each
 * checklist line's name and raw measure (before conversion, so the unit is
 * left out), servings, and the mocktail picks (AC-12).
 */
export function guidedFingerprint(
  steps: readonly Pick<GuidedStep, "text">[],
  lines: readonly Pick<GuidedLine, "name" | "measure">[],
  servings: number,
  picks: MocktailPicks,
): string {
  const sortedPicks = Object.entries(picks)
    .slice()
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([lineKey, substituteId]) => `${lineKey}=${substituteId}`);
  // Unit separator and record separator keep "ab"+"c" apart from "a"+"bc".
  const text = [
    steps.map((step) => step.text).join("\u001f"),
    lines.map((line) => `${line.name}\u001f${line.measure ?? ""}`).join("\u001e"),
    String(servings > 1 ? servings : 1),
    sortedPicks.join(","),
  ].join("\u001d");
  return fnv1a(text);
}

export interface GuidedResume {
  readonly key: string;
  readonly fingerprint: string;
  /** 0 is the checklist; clamped to the step count when applied. */
  readonly stepIndex: number;
  /** Checklist row keys. */
  readonly checked: readonly string[];
  /** ISO timestamp. */
  readonly savedAt: string;
}

export function guidedResumeEntry(input: Omit<GuidedResume, "savedAt">, now: Date): GuidedResume {
  return { ...input, checked: [...input.checked], savedAt: now.toISOString() };
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * A stored entry, or null when missing, corrupt, or older than 2 hours
 * (the caller deletes a stored value that reads as null, AC-12).
 */
export function readGuidedResume(raw: string | null, now: Date): GuidedResume | null {
  if (raw === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  const { key, fingerprint, stepIndex, checked, savedAt } = value;
  if (
    typeof key !== "string" ||
    typeof fingerprint !== "string" ||
    typeof stepIndex !== "number" ||
    !Number.isInteger(stepIndex) ||
    stepIndex < 0 ||
    !Array.isArray(checked) ||
    !checked.every((item) => typeof item === "string") ||
    typeof savedAt !== "string"
  ) {
    return null;
  }
  const savedTime = Date.parse(savedAt);
  if (!Number.isFinite(savedTime)) return null;
  const age = now.getTime() - savedTime;
  if (age < 0 || age >= GUIDED_RESUME_MAX_AGE_MS) return null;
  return { key, fingerprint, stepIndex, checked: checked as readonly string[], savedAt };
}

export type GuidedResumeOutcome =
  | { readonly kind: "fresh" }
  | { readonly kind: "changed" }
  | {
      readonly kind: "resume";
      readonly stepIndex: number;
      readonly checked: readonly string[];
    };

/**
 * What opening guided mode does with a stored entry (AC-12): no entry
 * starts fresh; a matching fingerprint returns to the saved step (clamped to
 * the step count) with the same rows checked; a different one starts at the
 * checklist with "This recipe changed, so we started over".
 */
export function resolveGuidedResume(
  entry: GuidedResume | null,
  fingerprint: string,
  stepCount: number,
): GuidedResumeOutcome {
  if (entry === null) return { kind: "fresh" };
  if (entry.fingerprint !== fingerprint) return { kind: "changed" };
  return {
    kind: "resume",
    stepIndex: Math.min(entry.stepIndex, Math.max(0, stepCount)),
    checked: entry.checked,
  };
}
