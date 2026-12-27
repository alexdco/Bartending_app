/**
 * Spec 0107: ingredient price tiers and the starter kit budget choice.
 * Pure values and helpers only, so tsx scripts can import them through the
 * `@bartendingapp/shared/price-tier` subpath.
 */

/** Ordered cheapest first: the order is the cap order (AC-9). */
export const PRICE_TIERS = ["budget", "mid", "premium"] as const;

export type PriceTier = (typeof PRICE_TIERS)[number];

/**
 * AC-1: typical US shelf price of the common retail bottle. Budget is under
 * `low`, mid range is `low` to `high`, premium is above `high`. Feeds the
 * propose prompt and the page note (AC-8).
 */
export const PRICE_TIER_BANDS_USD = { low: 20, high: 40 } as const;

export function isPriceTier(value: unknown): value is PriceTier {
  return typeof value === "string" && (PRICE_TIERS as readonly string[]).includes(value);
}

/** 0 for budget, 1 for mid, 2 for premium. */
export function priceTierRank(tier: PriceTier): number {
  return PRICE_TIERS.indexOf(tier);
}

/** The kit's price range choice: no cap, up to mid range, or budget only. */
export type StarterKitBudget = "any" | "mid" | "budget";

export const STARTER_KIT_BUDGETS: readonly StarterKitBudget[] = ["any", "mid", "budget"];

/** AC-6: a single exact `mid` or `budget`; anything else (missing, repeated, unknown) is `any`. */
export function parseStarterKitBudget(
  value: string | readonly string[] | null | undefined,
): StarterKitBudget {
  return value === "mid" || value === "budget" ? value : "any";
}

/** AC-9: the highest tier a choice allows, or null for no cap. */
export function budgetCap(budget: StarterKitBudget): PriceTier | null {
  return budget === "any" ? null : budget;
}

/** AC-12: the next looser choice, or null when there is none. */
export function raiseBudget(budget: StarterKitBudget): StarterKitBudget | null {
  return budget === "budget" ? "mid" : budget === "mid" ? "any" : null;
}

/** AC-9: within a cap when priced and at or below it; no cap allows everything. */
export function isWithinBudget(tier: PriceTier | null, cap: PriceTier | null): boolean {
  if (cap === null) {
    return true;
  }
  return tier !== null && priceTierRank(tier) <= priceTierRank(cap);
}

/**
 * AC-8: the two band edges as whole dollar amounts for the page note, so the
 * translated message only places `{low}` and `{high}` and never retypes a number.
 */
export function formatPriceTierBands(locale: string): {
  readonly low: string;
  readonly high: string;
} {
  const format = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  return {
    low: format.format(PRICE_TIER_BANDS_USD.low),
    high: format.format(PRICE_TIER_BANDS_USD.high),
  };
}
