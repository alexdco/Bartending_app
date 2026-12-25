// Party planner maths (spec 0072): the even split of planned servings, each
// drink's batch through computeBatch, and the merged shopping list with
// alcohol rounded up to whole bottles. Pure and side effect free: every
// value here is derived at read time and never stored (Key invariants).
// Batch maths never forks: per drink amounts come only from computeBatch;
// this module only sums, rounds bottles, and merges.
// Spec: docs/specs/0072-party-planner/index.md

import {
  computeBatch,
  defaultDilutionFor,
  formatBatchAmount,
  DEFAULT_PART_SIZE,
  hasPartIngredient,
  MAX_SERVINGS,
  partSizeUnitFor,
  type BatchResult,
  type BatchUnit,
  type DilutionLevel,
  type PartSize,
} from "./batch";
import type { IngredientCategory } from "./ingredientCategory";
import type { Locale } from "./locale";
import { buildMocktailVersion, hasFullMocktailVersion } from "./mocktailVersion";
import type { RecipeDetail, RecipeIngredientDetail } from "./recipes";
import { COUNTED_UNITS, type CountedUnit } from "./units";

/** Field ranges, mirrored by the party_plans and party_plan_drinks check constraints (AC-1, AC-5, AC-16). */
export const PARTY_PLAN_LIMITS = {
  maxPlans: 50,
  maxDrinks: 5,
  nameMaxLength: 80,
  guestCountMin: 1,
  guestCountMax: 200,
  guestCountDefault: 10,
  drinksPerGuestMin: 1,
  drinksPerGuestMax: 10,
  drinksPerGuestDefault: 2,
  servingsOverrideMin: 1,
  servingsOverrideMax: MAX_SERVINGS,
} as const;

/** A plan name, trimmed, 1 to 80 characters (AC-1); null when invalid. */
export function validatePlanName(raw: string): string | null {
  const trimmed = raw.trim();
  return trimmed.length >= 1 && trimmed.length <= PARTY_PLAN_LIMITS.nameMaxLength ? trimmed : null;
}

/** A whole number typed into a plan field, within [min, max] (AC-1, AC-5); null when invalid. */
export function parsePlanInteger(raw: string, min: number, max: number): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  return value >= min && value <= max ? value : null;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * A typed party date (AC-1, optional): "" means no date; a real calendar day
 * as yyyy-mm-dd is kept; anything else is "invalid". Used where no native
 * date picker exists (mobile).
 */
export function parsePartyDateInput(raw: string): string | null | "invalid" {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return null;
  }
  const match = ISO_DATE.exec(trimmed);
  if (match === null) {
    return "invalid";
  }
  const [, year, month, day] = match.map(Number) as [number, number, number, number];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
    ? trimmed
    : "invalid";
}

/**
 * A plan's party date (yyyy-mm-dd, no time zone) in the reader's locale.
 * Read and printed as UTC so the day never shifts across time zones.
 */
export function formatPartyDate(isoDate: string, locale: Locale): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  return Number.isNaN(parsed.getTime())
    ? isoDate
    : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(parsed);
}

/** Bottle size per category; categories absent here show a volume only (AC-8). */
export const BOTTLE_ML_BY_CATEGORY: Readonly<Partial<Record<IngredientCategory, number>>> = {
  spirit: 750,
  liqueur: 750,
  wine_beer: 750,
};

/**
 * Whole bottles for a volume, rounded up. The 1e-6 tolerance keeps float
 * noise (750.0000001 ml) from adding a bottle (Value sourcing).
 */
export function bottleCount(amountMl: number, bottleMl: number): number {
  return Math.ceil(amountMl / bottleMl - 1e-6);
}

/**
 * Splits a total across `count` drinks (AC-5): the floor share each, with
 * the remainder going one each to the earliest drinks. 61 over 3 gives
 * [21, 20, 20]; 1 over 3 gives [1, 0, 0].
 */
export function splitServings(total: number, count: number): number[] {
  if (count <= 0) {
    return [];
  }
  const share = Math.floor(total / count);
  const remainder = total - share * count;
  return Array.from({ length: count }, (_, index) => share + (index < remainder ? 1 : 0));
}

/**
 * How a drink card renders (State transitions: computed at read time).
 * `mocktail_lost` (spec 0097 AC-14): served as a mocktail, but the drink no
 * longer has a full mocktail version, so it is left out of the totals.
 */
export type PartyDrinkState =
  | "loading"
  | "ok"
  | "zero_servings"
  | "over_cap"
  | "unavailable"
  | "mocktail_hidden"
  | "mocktail_lost";

export interface PartyPlanDrinkInput {
  recipeId: string;
  servingsOverride: number | null;
  /** Null means the recipe method's default (spec 0054). */
  dilutionLevel: DilutionLevel | null;
  customDilutionPercent: number | null;
  /** The loaded recipe detail; null when it can no longer be read (AC-13), undefined while loading. */
  detail: RecipeDetail | null | undefined;
  /** Spec 0097 AC-11: serve as the mocktail version. Missing reads as false. */
  asMocktail?: boolean;
}

export interface PlannedDrink {
  recipeId: string;
  state: PartyDrinkState;
  /** Null for drinks that do not count (loading, unavailable, mocktail hidden). */
  servings: number | null;
  /** The servings before any override: the drink's even share, null when it does not count. */
  evenShare: number | null;
  servingsOverride: number | null;
  /** The dilution in effect: the saved level, else the method default. */
  dilutionLevel: DilutionLevel;
  customDilutionPercent: number | null;
  detail: RecipeDetail | null;
  /** Spec 0097 AC-11: the drink is served as its mocktail version. */
  asMocktail: boolean;
  /**
   * Spec 0097 AC-13: the lines every planner reader uses: the mocktail
   * version (rank 1 swaps) for a counting mocktail drink, else
   * `detail.ingredients`. Null when the drink does not count.
   */
  lines: readonly RecipeIngredientDetail[] | null;
  /** Set only for "ok" drinks. */
  batch: BatchResult | null;
}

export interface PlanSheet {
  /** guest count × drinks per guest (AC-5). */
  plannedTotal: number;
  /** The sum of servings across counting drinks (AC-5). */
  actualTotal: number;
  drinks: PlannedDrink[];
}

export interface PlanSheetInput {
  guestCount: number;
  drinksPerGuest: number;
  unit: BatchUnit;
  /** In drink order: created_at, then recipe_id. */
  drinks: readonly PartyPlanDrinkInput[];
  mocktailsOnly: boolean;
  locale: Locale;
}

/**
 * The state of a drink that takes no share of the split, in the State
 * transitions order; null when it counts. `mocktail_hidden` wins over
 * `mocktail_lost` (spec 0097 AC-2).
 */
function nonCountingState(
  drink: PartyPlanDrinkInput,
  mocktailsOnly: boolean,
): PartyDrinkState | null {
  if (drink.detail === undefined) {
    return "loading";
  }
  if (drink.detail === null) {
    return "unavailable";
  }
  if (mocktailsOnly && !drink.detail.mocktailSafe) {
    return "mocktail_hidden";
  }
  if (drink.asMocktail === true && !hasFullMocktailVersion(drink.detail)) {
    return "mocktail_lost";
  }
  return null;
}

function countsInSplit(drink: PartyPlanDrinkInput, mocktailsOnly: boolean): boolean {
  return nonCountingState(drink, mocktailsOnly) === null;
}

/**
 * Spec 0097 AC-13: the effective lines of a counting drink. A mocktail drink
 * uses rank 1 swaps (no stored picks), so owner and co-host totals agree.
 */
function effectiveLines(
  detail: RecipeDetail,
  asMocktail: boolean,
): readonly RecipeIngredientDetail[] {
  return asMocktail
    ? buildMocktailVersion({ ingredients: detail.ingredients, picks: {} }).lines
    : detail.ingredients;
}

function partSizeFor(lines: readonly RecipeIngredientDetail[], unit: BatchUnit): PartSize | null {
  if (!hasPartIngredient(lines)) {
    return null;
  }
  const partUnit = partSizeUnitFor(unit);
  return { value: DEFAULT_PART_SIZE[partUnit], unit: partUnit };
}

/**
 * Builds the batch sheet (AC-5, AC-6, AC-7, AC-12, AC-13): the even split
 * over counting drinks (loaded, and mocktail safe in the mode), each drink's
 * servings (override, else its share), state, and batch.
 */
export function planDrinkBatches(input: PlanSheetInput): PlanSheet {
  const { guestCount, drinksPerGuest, unit, drinks, mocktailsOnly, locale } = input;
  const plannedTotal = guestCount * drinksPerGuest;
  const countingCount = drinks.filter((drink) => countsInSplit(drink, mocktailsOnly)).length;
  const shares = splitServings(plannedTotal, countingCount);

  const planned = drinks.reduce<{ readonly index: number; readonly list: PlannedDrink[] }>(
    (acc, drink) => {
      const detail = drink.detail ?? null;
      const dilutionLevel = drink.dilutionLevel ?? defaultDilutionFor(detail?.method ?? null);
      const customDilutionPercent =
        dilutionLevel === "custom" ? (drink.customDilutionPercent ?? 0) : null;
      const asMocktail = drink.asMocktail === true;
      const base = {
        recipeId: drink.recipeId,
        servingsOverride: drink.servingsOverride,
        dilutionLevel,
        customDilutionPercent,
        detail,
        asMocktail,
      };

      const skipped = nonCountingState(drink, mocktailsOnly);
      if (skipped !== null || detail === null) {
        return {
          index: acc.index,
          list: [
            ...acc.list,
            {
              ...base,
              state: skipped ?? "unavailable",
              servings: null,
              evenShare: null,
              lines: null,
              batch: null,
            },
          ],
        };
      }

      const lines = effectiveLines(detail, asMocktail);

      const evenShare = shares[acc.index] ?? 0;
      const servings = drink.servingsOverride ?? evenShare;
      const state: PartyDrinkState =
        servings <= 0 ? "zero_servings" : servings > MAX_SERVINGS ? "over_cap" : "ok";
      const batch =
        state === "ok"
          ? computeBatch(lines, {
              servings,
              scope: "everything",
              unit,
              dilutionLevel,
              customDilutionPercent,
              partSize: partSizeFor(lines, unit),
              locale,
            })
          : null;

      return {
        index: acc.index + 1,
        list: [...acc.list, { ...base, state, servings, evenShare, lines, batch }],
      };
    },
    { index: 0, list: [] },
  ).list;

  const actualTotal = planned.reduce((sum, drink) => sum + (drink.servings ?? 0), 0);

  return { plannedTotal, actualTotal, drinks: planned };
}

export interface MergedCount {
  unit: CountedUnit;
  value: number;
}

export interface MergedLine {
  ingredientId: string;
  /** The first contributing batch line's localized name. */
  name: string;
  category: IngredientCategory | null;
  /** Unrounded total ml (high end of ranges); null when no line adds volume. */
  amountMl: number | null;
  /** Set for spirit, liqueur, and wine_beer lines that have a volume. */
  bottleMl: number | null;
  bottles: number | null;
  /** One entry per counted unit, in COUNTED_UNITS order. */
  counts: MergedCount[];
  /** At least one contributing line is unscaled: "as needed" alone, or "+ as needed" beside a total. */
  asNeeded: boolean;
  /** Localized names of the drinks that use it, once each, in drink order. */
  drinkNames: string[];
}

interface MergeAccumulator {
  ingredientId: string;
  name: string;
  category: IngredientCategory | null;
  amountMl: number;
  hasVolume: boolean;
  counts: Readonly<Partial<Record<CountedUnit, number>>>;
  asNeeded: boolean;
  drinkNames: readonly string[];
}

/**
 * Merges every "ok" drink's batch into one shopping list (AC-8): one line
 * per ingredient id, staples and the water line left out. Volume sums the
 * high end of ranges and never includes lines that carry a count; counts
 * sum per counted unit; unscaled lines mark "as needed".
 */
export function mergePartyList(drinks: readonly PlannedDrink[]): MergedLine[] {
  const merged = drinks.reduce<ReadonlyMap<string, MergeAccumulator>>((acc, drink) => {
    if (
      drink.state !== "ok" ||
      drink.batch === null ||
      drink.detail === null ||
      drink.lines === null
    ) {
      return acc;
    }
    const detail = drink.detail;
    // Spec 0097 AC-13: the effective lines, so a mocktail drink merges its swaps.
    const ingredientById = new Map(drink.lines.map((i) => [i.ingredientId, i]));

    return drink.batch.lines.reduce<ReadonlyMap<string, MergeAccumulator>>((inner, line) => {
      const ingredient = ingredientById.get(line.ingredientId);
      if (ingredient === undefined || ingredient.isStaple || line.state === "excluded") {
        return inner;
      }
      const existing = inner.get(line.ingredientId);
      const current: MergeAccumulator = existing ?? {
        ingredientId: line.ingredientId,
        name: line.name,
        category: ingredient.category,
        amountMl: 0,
        hasVolume: false,
        counts: {},
        asNeeded: false,
        drinkNames: [],
      };
      const drinkNames = current.drinkNames.includes(detail.name)
        ? current.drinkNames
        : [...current.drinkNames, detail.name];

      const next: MergeAccumulator =
        line.state === "unscaled"
          ? { ...current, asNeeded: true, drinkNames }
          : line.count !== null
            ? {
                ...current,
                counts: {
                  ...current.counts,
                  [line.count.unit]:
                    (current.counts[line.count.unit] ?? 0) +
                    (line.count.maxValue ?? line.count.value),
                },
                drinkNames,
              }
            : line.amountMl !== null
              ? {
                  ...current,
                  amountMl: current.amountMl + (line.amountMlMax ?? line.amountMl),
                  hasVolume: true,
                  drinkNames,
                }
              : { ...current, drinkNames };

      return new Map(inner).set(line.ingredientId, next);
    }, acc);
  }, new Map());

  return [...merged.values()].map((entry) => {
    const amountMl = entry.hasVolume && entry.amountMl > 0 ? entry.amountMl : null;
    const bottleSize = entry.category === null ? undefined : BOTTLE_ML_BY_CATEGORY[entry.category];
    const bottleMl = amountMl !== null && bottleSize !== undefined ? bottleSize : null;
    return {
      ingredientId: entry.ingredientId,
      name: entry.name,
      category: entry.category,
      amountMl,
      bottleMl,
      bottles: bottleMl !== null && amountMl !== null ? bottleCount(amountMl, bottleMl) : null,
      counts: COUNTED_UNITS.flatMap((unit) => {
        const value = entry.counts[unit];
        return value === undefined ? [] : [{ unit, value }];
      }),
      asNeeded: entry.asNeeded,
      drinkNames: [...entry.drinkNames],
    };
  });
}

/** The line has nothing to measure: show "as needed" alone (AC-8). */
export function isAsNeededOnly(line: MergedLine): boolean {
  return line.amountMl === null && line.counts.length === 0;
}

/** Sending is blocked while any drink is over 500 servings (AC-7). */
export function canSendPlan(sheet: PlanSheet): boolean {
  return !sheet.drinks.some((drink) => drink.state === "over_cap");
}

/**
 * Initial and carried tick state (AC-9): ids already in `previous` keep
 * their tick; a newly appearing id starts ticked unless it is in the pantry.
 */
export function reconcileTicks(
  previous: ReadonlyMap<string, boolean>,
  lines: readonly MergedLine[],
  pantryIds: ReadonlySet<string>,
): ReadonlyMap<string, boolean> {
  return new Map(
    lines.map((line) => [
      line.ingredientId,
      previous.get(line.ingredientId) ?? !pantryIds.has(line.ingredientId),
    ]),
  );
}

/** One row of the send_party_list payload; quantity fields null for "as needed". */
export interface PartyListSendItem {
  ingredient_id: string;
  amount_ml: number | null;
  amount_unit: BatchUnit | null;
  bottle_ml: number | null;
  count: number | null;
  count_unit: CountedUnit | null;
}

/**
 * The send payload for the ticked lines (AC-10): the unrounded volume in the
 * plan unit, the bottle size for bottle lines, and the count. The list row
 * holds one count, so a line counted in two units (rare: dashes in one
 * recipe, drops in another) sends the first in COUNTED_UNITS order.
 */
export function toSendItems(
  lines: readonly MergedLine[],
  ticks: ReadonlyMap<string, boolean>,
  unit: BatchUnit,
): PartyListSendItem[] {
  return lines
    .filter((line) => ticks.get(line.ingredientId) === true)
    .map((line) => {
      const firstCount = line.counts[0] ?? null;
      return {
        ingredient_id: line.ingredientId,
        amount_ml: line.amountMl,
        amount_unit: line.amountMl === null ? null : unit,
        bottle_ml: line.bottleMl,
        count: firstCount?.value ?? null,
        count_unit: firstCount?.unit ?? null,
      };
    });
}

/** One piece of a formatted quantity; the app renders counts with their plural word. */
export type QuantityPart =
  | { kind: "bottles"; bottles: number; bottleMl: number }
  | { kind: "volume"; text: string }
  | { kind: "count"; value: number; unit: CountedUnit };

export interface QuantityFields {
  amountMl: number | null;
  amountUnit: BatchUnit | null;
  bottleMl: number | null;
  count: number | null;
  countUnit: CountedUnit | null;
}

/**
 * The quantity pieces of a shopping list row (AC-11): bottle rows as the
 * bottle count with its size in ml, volume rows in the unit they were sent
 * in, and a count with its unit. Empty for a row with no quantity, which
 * then renders exactly as before.
 */
export function quantityParts(fields: QuantityFields, locale: Locale): QuantityPart[] {
  const volume: QuantityPart[] =
    fields.amountMl === null || fields.amountUnit === null
      ? []
      : fields.bottleMl !== null
        ? [
            {
              kind: "bottles",
              bottles: bottleCount(fields.amountMl, fields.bottleMl),
              bottleMl: fields.bottleMl,
            },
          ]
        : [{ kind: "volume", text: formatBatchAmount(fields.amountMl, fields.amountUnit, locale) }];
  const count: QuantityPart[] =
    fields.count === null || fields.countUnit === null
      ? []
      : [{ kind: "count", value: fields.count, unit: fields.countUnit }];
  return [...volume, ...count];
}
