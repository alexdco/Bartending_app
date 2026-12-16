import { DEFAULT_PART_SIZE, defaultDilutionFor, dilutionPercent } from "./batch";
import { isAlcoholicCategory } from "./ingredientCategory";
import type { Locale } from "./locale";
import { formatNumber } from "./numberFormat";
import type { RecipeIngredientDetail, RecipeMethod } from "./recipes";
import { COUNTED_UNIT_ML, isVolumeUnit, roundToTenth, toMl } from "./units";

/**
 * Drink strength estimate (spec 0078): an approximate ABV and standard drinks
 * per single drink as written, from reviewed ingredient ABV, measured
 * volumes, and the batch panel's default dilution. Pure: both apps render
 * this, neither computes any part of it.
 */

/** One drop, in ml (spec 0078 AC-3). */
export const DROP_ML = 0.05;

/** Ethanol density, grams per ml (spec 0078 AC-3). */
export const ETHANOL_G_PER_ML = 0.789;

/**
 * Grams of alcohol in one standard drink, by locale (spec 0078 AC-7). `pt`
 * follows Brazil; the WHO 10 g is used where a language has no single
 * national standard.
 */
export const STANDARD_DRINK_GRAMS: Readonly<Record<Locale, number>> = {
  en: 14,
  es: 10,
  pt: 14,
  fr: 10,
  ru: 10,
  hi: 10,
  ja: 10,
  ko: 10,
  zh: 10,
};

/**
 * `noEstimate` (spec 0096 AC-5): an alcoholic line has no usable volume and
 * a person reviewed it as truly having no fixed amount.
 */
export type StrengthState = "none" | "insufficient" | "noEstimate" | "drinksOnly" | "full";

/** Unrounded; low equals high for a single value. */
export interface StrengthRange {
  readonly low: number;
  readonly high: number;
}

export interface StrengthEstimate {
  readonly state: StrengthState;
  /** Percent; only in the full state. */
  readonly abv: StrengthRange | null;
  /** Standard drinks; in the full and drinksOnly states. */
  readonly drinks: StrengthRange | null;
  /** Grams of alcohol; in the full and drinksOnly states. */
  readonly grams: StrengthRange | null;
  /** Water the method's default dilution adds, percent of the liquid. */
  readonly dilutionPercent: number;
  readonly gramsPerDrink: number;
  /** Any counted line measured in parts: the info panel notes 1 part = 30 ml. */
  readonly hasPartLine: boolean;
  /** Blended: drinksOnly because of ice, not a top up (spec 0078 AC-6). */
  readonly isBlend: boolean;
}

export type StrengthLine = Pick<
  RecipeIngredientDetail,
  "amountValue" | "amountMaxValue" | "amountUnit" | "category" | "abv" | "volumeRole"
> & {
  /** Spec 0096 AC-4: absent means false, so older fixtures and callers keep working. */
  readonly noMeasureReviewed?: boolean;
};

/** ml for one unit of the line's unit, or null when it has no volume. */
function mlPerUnit(unit: StrengthLine["amountUnit"]): number | null {
  if (unit === null) {
    return null;
  }
  if (isVolumeUnit(unit)) {
    return toMl(1, unit);
  }
  switch (unit) {
    case "part":
      return DEFAULT_PART_SIZE.ml;
    case "dash":
    case "splash":
      return COUNTED_UNIT_ML[unit];
    case "drop":
      return DROP_ML;
    // A plain count and a garnish (spec 0092 AC-6) add no alcohol volume.
    case "each":
    case "slice":
    case "wedge":
    case "twist":
    case "sprig":
    case "wheel":
      return null;
  }
}

/** A line's usable volume in unrounded ml, low and high ends (AC-3), or null. */
export function usableVolume(line: StrengthLine): StrengthRange | null {
  const perUnit = mlPerUnit(line.amountUnit);
  if (perUnit === null || line.amountValue === null || line.amountValue <= 0) {
    return null;
  }
  const high = line.amountMaxValue ?? line.amountValue;
  return { low: line.amountValue * perUnit, high: high * perUnit };
}

interface MeasuredLine {
  readonly line: StrengthLine;
  readonly ml: StrengthRange | null;
  readonly alcoholic: boolean;
}

const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

function emptyEstimate(
  state: "none" | "insufficient" | "noEstimate",
  base: Omit<StrengthEstimate, "state" | "abv" | "drinks" | "grams">,
): StrengthEstimate {
  return { ...base, state, abv: null, drinks: null, grams: null };
}

/** The estimate for one drink as written (spec 0078 AC-2, AC-3, AC-5, AC-7). Total. */
export function estimateStrength(
  lines: readonly StrengthLine[],
  method: RecipeMethod | null,
  locale: Locale,
): StrengthEstimate {
  const percent = dilutionPercent(defaultDilutionFor(method), null);
  const gramsPerDrink = STANDARD_DRINK_GRAMS[locale];
  // Test null first: isAlcoholicCategory(null) is true, but a null category
  // line is never an alcoholic line here (AC-2).
  const measured: readonly MeasuredLine[] = lines.map((line) => ({
    line,
    ml: usableVolume(line),
    alcoholic: line.category !== null && isAlcoholicCategory(line.category),
  }));
  // Lines that add liquid: alcoholic lines and every non garnish line.
  const liquidLines = measured.filter((m) => m.alcoholic || m.line.volumeRole !== "garnish");
  const base = {
    dilutionPercent: percent,
    gramsPerDrink,
    hasPartLine: liquidLines.some((m) => m.ml !== null && m.line.amountUnit === "part"),
    isBlend: method === "blend",
  };

  // 1. none: no alcoholic line, every category known.
  if (measured.every((m) => m.line.category !== null && !m.alcoholic)) {
    return emptyEstimate("none", base);
  }
  // 2. insufficient: an unknown category, an unreviewed ABV, or an unmeasured
  // alcoholic line nobody has reviewed (spec 0096 AC-5).
  const unmeasuredAlcoholic = (m: MeasuredLine): boolean => m.alcoholic && m.ml === null;
  const marked = (m: MeasuredLine): boolean => m.line.noMeasureReviewed === true;
  if (
    measured.some(
      (m) =>
        m.line.category === null ||
        (m.alcoholic && m.line.abv === null) ||
        (unmeasuredAlcoholic(m) && !marked(m)),
    )
  ) {
    return emptyEstimate("insufficient", base);
  }
  // 3. noEstimate: every unmeasured alcoholic line is reviewed as having no
  // fixed amount. The mark is read nowhere else: a marked line with a volume
  // counts as measured.
  if (measured.some(unmeasuredAlcoholic)) {
    return emptyEstimate("noEstimate", base);
  }

  const alcoholic = measured.filter((m) => m.alcoholic);
  const others = liquidLines.filter((m) => !m.alcoholic);
  const alcoholMl = (end: "low" | "high"): number =>
    sum(alcoholic.map((m) => ((m.ml as StrengthRange)[end] * (m.line.abv as number)) / 100));
  const alcohol = { low: alcoholMl("low"), high: alcoholMl("high") };

  // Final guard: every alcoholic line reviewed at 0% (AC-2).
  if (alcohol.high === 0) {
    return emptyEstimate("none", base);
  }

  const grams = { low: alcohol.low * ETHANOL_G_PER_ML, high: alcohol.high * ETHANOL_G_PER_ML };
  const drinks = { low: grams.low / gramsPerDrink, high: grams.high / gramsPerDrink };

  // 4. drinksOnly: an unmeasured liquid (a top up), or a blended drink.
  if (method === "blend" || others.some((m) => m.ml === null)) {
    return { ...base, state: "drinksOnly", abv: null, drinks, grams };
  }

  // 5. full. ABV is not monotone: more mixer lowers it (AC-5).
  const alcoholicLiquid = (end: "low" | "high"): number =>
    sum(alcoholic.map((m) => (m.ml as StrengthRange)[end]));
  const otherLiquid = (end: "low" | "high"): number =>
    sum(others.map((m) => (m.ml as StrengthRange)[end]));
  const diluted = (liquid: number): number => liquid + (liquid * percent) / 100;
  const abvOf = (alcoholMlValue: number, liquid: number): number =>
    liquid > 0 ? (alcoholMlValue / diluted(liquid)) * 100 : 0;
  const abv = {
    low: abvOf(alcohol.low, alcoholicLiquid("low") + otherLiquid("high")),
    high: abvOf(alcohol.high, alcoholicLiquid("high") + otherLiquid("low")),
  };
  return { ...base, state: "full", abv, drinks, grams };
}

/** Translated wording the formatter needs; each app builds it from its locale files. */
export interface StrengthWords {
  /** "under {value}" */
  readonly under: (value: string) => string;
  /** "{low} to {high}" */
  readonly range: (low: string, high: string) => string;
  /** "{value}%" (the locale's percent spacing) */
  readonly percent: (value: string) => string;
}

export interface StrengthDisplay {
  /** "22%", "under 1% to 3%"; null outside the full state. */
  readonly abv: string | null;
  /** "1.3", "under 0.1 to 1.2"; null in none and insufficient. */
  readonly drinks: string | null;
  /** "19", "18 to 20"; null in none and insufficient. */
  readonly grams: string | null;
  /** The rounded high end of drinks, for the plural form ("1 standard drink"). */
  readonly drinksPluralValue: number;
}

interface Rounding {
  /** Values below this show as "under {threshold}". */
  readonly underBelow: number;
  readonly threshold: number;
  readonly digits: number;
  readonly round: (value: number) => number;
}

const WHOLE: Rounding = { underBelow: 0.5, threshold: 1, digits: 0, round: Math.round };
const TENTH: Rounding = { underBelow: 0.05, threshold: 0.1, digits: 1, round: roundToTenth };

function formatEnd(
  value: number,
  rounding: Rounding,
  locale: Locale,
  words: StrengthWords,
  unit: (text: string) => string,
): string {
  return value < rounding.underBelow
    ? words.under(unit(formatNumber(rounding.threshold, locale, rounding.digits)))
    : unit(formatNumber(rounding.round(value), locale, rounding.digits));
}

function formatFigure(
  range: StrengthRange,
  rounding: Rounding,
  locale: Locale,
  words: StrengthWords,
  unit: (text: string) => string = (text) => text,
): string {
  const low = formatEnd(range.low, rounding, locale, words, unit);
  const high = formatEnd(range.high, rounding, locale, words, unit);
  return low === high ? low : words.range(low, high);
}

/** Display text for an estimate (spec 0078 AC-4, AC-5). The one place rounding happens. */
export function formatStrength(
  estimate: StrengthEstimate,
  locale: Locale,
  words: StrengthWords,
): StrengthDisplay {
  return {
    abv: estimate.abv ? formatFigure(estimate.abv, WHOLE, locale, words, words.percent) : null,
    drinks: estimate.drinks ? formatFigure(estimate.drinks, TENTH, locale, words) : null,
    grams: estimate.grams ? formatFigure(estimate.grams, WHOLE, locale, words) : null,
    drinksPluralValue: estimate.drinks ? roundToTenth(estimate.drinks.high) : 0,
  };
}

/** Which dilution sentence the info panel uses (spec 0078 AC-6). */
export type StrengthDilutionNote = "stir" | "shake" | "none";

/** Why the ABV is left out in the drinksOnly state (spec 0078 AC-6). */
export type StrengthNoAbvReason = "topUp" | "blend";

/** What the info panel says, beyond the fixed estimate disclaimer (spec 0078 AC-6). */
export interface StrengthInfo {
  readonly dilution: StrengthDilutionNote;
  /** "Assumes 1 part = 30 ml", only when a part line exists. */
  readonly showPartSize: boolean;
  /** Set only in the drinksOnly state. */
  readonly noAbvReason: StrengthNoAbvReason | null;
}

/** The info panel's notes for an estimate, so both apps say the same thing. */
export function strengthInfo(
  estimate: StrengthEstimate,
  method: RecipeMethod | null,
): StrengthInfo {
  const dilution: StrengthDilutionNote =
    estimate.dilutionPercent === 0 ? "none" : method === "shake" ? "shake" : "stir";
  return {
    dilution,
    showPartSize:
      estimate.state !== "insufficient" && estimate.state !== "noEstimate" && estimate.hasPartLine,
    noAbvReason: estimate.state === "drinksOnly" ? (estimate.isBlend ? "blend" : "topUp") : null,
  };
}
