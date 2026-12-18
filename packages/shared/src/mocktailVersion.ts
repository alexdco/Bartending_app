// Make it a mocktail (spec 0076). The one place that turns a recipe's lines
// plus the user's per line picks into the mocktail version: which lines swap,
// to what, at what amount, and which lines still contain alcohol. Pure: both
// apps feed its lines to their ingredient list, batch panel, and allergen
// section, and count its kinds for analytics.
// Spec: docs/specs/0076-make-it-mocktail/index.md

import type { Allergen } from "./allergens";
import { isAlcoholicCategory } from "./ingredientCategory";
import type { NaSwap, RecipeDetail, RecipeIngredientDetail } from "./recipes";
import { substituteRatioPhrase, type SubstituteRatioPhrase } from "./substitutes";

/**
 * - `unchanged`: not alcoholic (staples included), shown as is.
 * - `swapped`: alcoholic, shown as its selected non alcoholic swap.
 * - `no_swap`: alcoholic, classified, reviewed, no swap: "No good swap".
 * - `not_checked`: alcoholic, unclassified or not reviewed: "Not checked yet".
 */
export type MocktailLineKind = "unchanged" | "swapped" | "no_swap" | "not_checked";

/** One of a swapped line's swaps, for the "Other options" control (AC-5). */
export interface MocktailSwapOption {
  readonly substituteIngredientId: string;
  readonly name: string;
  readonly note: string | null;
  readonly ratio: number;
  /** The original amount times this swap's ratio; null when unparseable. */
  readonly amountValue: number | null;
  readonly amountMaxValue: number | null;
  /** Set only when the amount is unparseable and the ratio is not 1 (AC-4). */
  readonly ratioPhrase: SubstituteRatioPhrase | null;
  readonly selected: boolean;
}

export interface MocktailLine extends RecipeIngredientDetail {
  /** The original line's sortOrder as a string: React key and pick key (AC-5). */
  readonly lineKey: string;
  readonly originalIngredientId: string;
  readonly kind: MocktailLineKind;
  /** The replaced ingredient, for "replaces {ingredient}"; null unless swapped. */
  readonly original: { readonly ingredientId: string; readonly name: string } | null;
  /**
   * Every swap of a swapped line (up to 3) in rank order, the selected one
   * marked, so the user can always switch back (AC-5). Empty otherwise.
   */
  readonly alternatives: readonly MocktailSwapOption[];
  /** The selected swap's phrase for an unparseable amount (AC-4); null otherwise. */
  readonly ratioPhrase: SubstituteRatioPhrase | null;
  /** The selected swap's localized note; null when none or not swapped. */
  readonly note: string | null;
  /** Allergens the selected swap adds over the original line (AC-8). */
  readonly addedAllergens: readonly Allergen[];
  /** The selected swap's allergens are not reviewed: "check allergens" (AC-8). */
  readonly allergensUnknown: boolean;
  /** The selected swap is another line's original ingredient (AC-9). */
  readonly alreadyInDrink: boolean;
}

export interface MocktailVersion {
  /** Every alcoholic line is swapped: only then may the UI say "Mocktail version" (AC-7). */
  readonly fullyAlcoholFree: boolean;
  /** Alcoholic lines left without a swap, in recipe order (AC-7). */
  readonly remainingAlcoholic: readonly { readonly ingredientId: string; readonly name: string }[];
  readonly lines: readonly MocktailLine[];
}

/** `lineKey` → chosen substitute ingredient id. Unknown ids fall back to the first swap. */
export type MocktailPicks = Readonly<Record<string, string>>;

export interface BuildMocktailVersionInput {
  readonly ingredients: readonly RecipeIngredientDetail[];
  readonly picks: MocktailPicks;
}

export function mocktailLineKey(line: Pick<RecipeIngredientDetail, "sortOrder">): string {
  return String(line.sortOrder);
}

/** The line's swaps the client may offer: never an alcoholic one (AC-14, checked again here). */
function usableSwaps(line: RecipeIngredientDetail): readonly NaSwap[] {
  return line.naSwaps.filter((swap) => !isAlcoholicCategory(swap.category));
}

function isAlcoholicLine(line: RecipeIngredientDetail): boolean {
  return isAlcoholicCategory(line.category);
}

/**
 * AC-1: the switch shows only for a recipe that isn't mocktail safe and has
 * at least one alcoholic line (null category included) with a usable swap.
 */
export function isMocktailEligible(
  recipe: Pick<RecipeDetail, "mocktailSafe" | "ingredients">,
): boolean {
  return (
    !recipe.mocktailSafe &&
    recipe.ingredients.some((line) => isAlcoholicLine(line) && usableSwaps(line).length > 0)
  );
}

function scale(value: number | null, ratio: number): number | null {
  return value === null ? null : value * ratio;
}

function parseable(line: RecipeIngredientDetail): boolean {
  return line.amountValue !== null && line.amountUnit !== null;
}

function swapOption(
  line: RecipeIngredientDetail,
  swap: NaSwap,
  selected: boolean,
): MocktailSwapOption {
  return {
    substituteIngredientId: swap.substituteIngredientId,
    name: swap.name,
    note: swap.note,
    ratio: swap.ratio,
    amountValue: scale(line.amountValue, swap.ratio),
    amountMaxValue: scale(line.amountMaxValue, swap.ratio),
    ratioPhrase: parseable(line) ? null : substituteRatioPhrase(swap.ratio),
    selected,
  };
}

const NO_EXTRAS = {
  original: null,
  alternatives: [],
  ratioPhrase: null,
  note: null,
  addedAllergens: [],
  allergensUnknown: false,
  alreadyInDrink: false,
} as const;

function unswappedKind(line: RecipeIngredientDetail): MocktailLineKind {
  if (!isAlcoholicLine(line)) {
    return "unchanged";
  }
  return line.category !== null && line.swapsReviewed ? "no_swap" : "not_checked";
}

function swappedLine(
  line: RecipeIngredientDetail,
  swaps: readonly NaSwap[],
  pick: string | undefined,
  otherIngredientIds: ReadonlySet<string>,
): MocktailLine {
  const selected =
    swaps.find((swap) => swap.substituteIngredientId === pick) ?? (swaps[0] as NaSwap);
  const originalAllergens = line.allergens ?? [];
  const option = swapOption(line, selected, true);

  return {
    ...line,
    ingredientId: selected.substituteIngredientId,
    name: selected.name,
    category: selected.category,
    allergens: selected.allergens,
    isStaple: false,
    amountValue: option.amountValue,
    amountMaxValue: option.amountMaxValue,
    lineKey: mocktailLineKey(line),
    originalIngredientId: line.ingredientId,
    kind: "swapped",
    original: { ingredientId: line.ingredientId, name: line.name },
    alternatives: swaps.map((swap) =>
      swapOption(line, swap, swap.substituteIngredientId === selected.substituteIngredientId),
    ),
    ratioPhrase: option.ratioPhrase,
    note: selected.note,
    addedAllergens:
      selected.allergens === null
        ? []
        : selected.allergens.filter((allergen) => !originalAllergens.includes(allergen)),
    allergensUnknown: selected.allergens === null,
    alreadyInDrink: otherIngredientIds.has(selected.substituteIngredientId),
  };
}

/**
 * The mocktail version of a recipe (AC-3 to AC-9). Never throws. Lines keep
 * their order and are never merged: two lines that swap to the same
 * ingredient stay two lines with their own keys and picks.
 */
export function buildMocktailVersion(input: BuildMocktailVersionInput): MocktailVersion {
  const lines = input.ingredients.map((line, index): MocktailLine => {
    const swaps = isAlcoholicLine(line) ? usableSwaps(line) : [];
    if (swaps.length > 0) {
      const otherIngredientIds = new Set(
        input.ingredients
          .filter((_, otherIndex) => otherIndex !== index)
          .map((other) => other.ingredientId),
      );
      return swappedLine(line, swaps, input.picks[mocktailLineKey(line)], otherIngredientIds);
    }
    return {
      ...line,
      ...NO_EXTRAS,
      lineKey: mocktailLineKey(line),
      originalIngredientId: line.ingredientId,
      kind: unswappedKind(line),
    };
  });

  const remainingAlcoholic = lines
    .filter((line) => line.kind === "no_swap" || line.kind === "not_checked")
    .map((line) => ({ ingredientId: line.ingredientId, name: line.name }));

  return { fullyAlcoholFree: remainingAlcoholic.length === 0, remainingAlcoholic, lines };
}

export interface MocktailCounts {
  readonly fullyAlcoholFree: boolean;
  readonly swappedCount: number;
  /** `no_swap` and `not_checked` lines together (AC-15). */
  readonly noSwapCount: number;
}

/** The `mocktail_toggled` counts (AC-15), always over the mocktail version. */
export function mocktailCounts(version: MocktailVersion): MocktailCounts {
  return {
    fullyAlcoholFree: version.fullyAlcoholFree,
    swappedCount: version.lines.filter((line) => line.kind === "swapped").length,
    noSwapCount: version.remainingAlcoholic.length,
  };
}

/**
 * Spec 0097 AC-1: the recipe has a full mocktail version (every alcoholic
 * line swapped). The client twin of the `mocktail_version_recipes` view; a
 * SQL check keeps the two in step.
 */
export function hasFullMocktailVersion(
  recipe: Pick<RecipeDetail, "mocktailSafe" | "ingredients">,
): boolean {
  return (
    isMocktailEligible(recipe) &&
    buildMocktailVersion({ ingredients: recipe.ingredients, picks: {} }).fullyAlcoholFree
  );
}

/**
 * Spec 0097 AC-10: the default pick per swapped line is the first usable
 * swap, in rank order, that you own. Lines with none owned are left out, so
 * `buildMocktailVersion` falls back to the first swap. Spread explicit picks
 * over this so a pick you make always wins.
 */
export function defaultMocktailPicks(
  ingredients: readonly RecipeIngredientDetail[],
  ownedIngredientIds: ReadonlySet<string>,
): MocktailPicks {
  return Object.fromEntries(
    ingredients.flatMap((line) => {
      if (!isAlcoholicLine(line)) {
        return [];
      }
      const owned = usableSwaps(line).find((swap) =>
        ownedIngredientIds.has(swap.substituteIngredientId),
      );
      return owned ? [[mocktailLineKey(line), owned.substituteIngredientId] as const] : [];
    }),
  );
}
