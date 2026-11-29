// Adult drink filter: a confirmed adult can switch every recipe list between
// all drinks and mocktails only. It reuses the mocktails only mode's database
// filter (spec 0063) but none of its restrictions: Learn, quizzes, Bartender
// Mode, and account stay open. Visitors in mocktails only mode are always
// filtered and never see the toggle. The choice lives only on the device.

export const DRINK_FILTER_KEY = "drink-filter";

export type DrinkFilter = "all" | "mocktails";

/** Any stored value other than "mocktails" (missing, stale, garbage) reads as "all". */
export function parseDrinkFilter(value: string | null | undefined): DrinkFilter {
  return value === "mocktails" ? "mocktails" : "all";
}

export function toggleDrinkFilter(filter: DrinkFilter): DrinkFilter {
  return filter === "mocktails" ? "all" : "mocktails";
}

export type MocktailsFilterInput = {
  /** In the under age mocktails only mode (spec 0063). */
  readonly mocktailsMode: boolean;
  readonly drinkFilter: DrinkFilter;
};

/** Whether recipe lists should ask the database for mocktail safe rows only. */
export function shouldFilterMocktails({
  mocktailsMode,
  drinkFilter,
}: MocktailsFilterInput): boolean {
  return mocktailsMode || drinkFilter === "mocktails";
}
