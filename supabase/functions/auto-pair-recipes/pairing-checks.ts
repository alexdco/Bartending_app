// Pure helpers for auto-pair-recipes (spec 0085 amendment, AC-13, AC-14).
// No npm: or jsr: imports, so the root vitest runs this file.
//
// Hand copy of packages/shared/src/foodPairings.ts (FOOD_GROUPS, the 0, 2, 3
// count rule) and of the recipe picks prompt builders in
// packages/shared/src/foodPairingSeed.ts, because an Edge Function cannot
// import packages/shared. Change both in the same commit:
// pairing-checks.test.ts fails until the prompt text and the per recipe
// verdicts match.

/** Hand copy of FOOD_GROUPS. */
export const FOOD_GROUPS = ["snack", "cheese", "seafood", "meat", "vegetarian", "dessert"] as const;

export type FoodGroup = (typeof FOOD_GROUPS)[number];

export const isFoodGroup = (value: unknown): value is FoodGroup =>
  typeof value === "string" && (FOOD_GROUPS as readonly string[]).includes(value);

/** Hand copy of PAIRING_COUNTS: a recipe has 0, 2, or 3 pairings. */
export const PAIRING_COUNTS: readonly number[] = [0, 2, 3];

export interface PairingPromptFood {
  readonly id: string;
  readonly name: string;
  readonly foodGroup: FoodGroup;
}

export interface PairingPromptRecipe {
  readonly id: string;
  readonly name: string;
  readonly drinkStyle: string;
  readonly axes: readonly string[];
  readonly ingredients: readonly string[];
}

export interface PairingIngredientRow {
  readonly measure: string | null;
  readonly sort_order: number;
  readonly ingredients: { readonly name: string } | null;
}

/** Hand copy of buildRecipePairingSystemPrompt. */
export const buildRecipePairingSystemPrompt = (foods: readonly PairingPromptFood[]): string =>
  [
    "You suggest food for a cocktail app's 'Pairs well with' line on each recipe page.",
    "Pick only from this food list (id: name), grouped by food group:",
    ...FOOD_GROUPS.flatMap((group) => [
      `${group}:`,
      ...foods.filter((f) => f.foodGroup === group).map((f) => `  ${f.id}: ${f.name}`),
    ]),
    "",
    "For each drink, either:",
    "- pick 2 or 3 different foods from the list, ranked best match first, each with a short",
    "  reason (one sentence, plain text, about the flavors that meet), and none_reason null; or",
    "- pick no foods and give a short none_reason.",
    "Rules:",
    "- Match the drink's flavor, weight, and style: bright citrus drinks with seafood and light",
    "  snacks, rich or stirred drinks with cheese, cured meat, or chocolate, creamy or sweet",
    "  drinks with desserts.",
    "- When two foods fit equally well, prefer foods from different groups.",
    "- No foods is better than a weak pick. A shooter, a hot toddy, or a drink you would not",
    "  serve alongside food may get none.",
    "- Use only ids from the list, exactly as written. Return one entry per drink, echoing its",
    "  id exactly.",
  ].join("\n");

/** Hand copy of describeRecipeForPairing. */
export const describeRecipeForPairing = (recipe: PairingPromptRecipe): string =>
  [
    `id: ${recipe.id}`,
    `name: ${recipe.name}`,
    `drink style: ${recipe.drinkStyle}`,
    `taste: ${recipe.axes.length > 0 ? recipe.axes.join(", ") : "unknown"}`,
    `ingredients: ${recipe.ingredients.join("; ")}`,
  ].join("\n");

/** Hand copy of recipeIngredientLines. */
export const recipeIngredientLines = (
  rows: readonly PairingIngredientRow[] | null,
): readonly string[] =>
  [...(rows ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((ri) => [ri.measure?.trim(), ri.ingredients?.name].filter(Boolean).join(" "))
    .filter((line) => line.length > 0);

/** The food list in prompt order: FOOD_GROUPS order, then sort_order, then id. */
export const orderFoods = (
  rows: readonly { id: string; name: string; food_group: string; sort_order: number }[],
): readonly PairingPromptFood[] =>
  rows
    .flatMap((row) =>
      isFoodGroup(row.food_group)
        ? [{ id: row.id, name: row.name, foodGroup: row.food_group, sortOrder: row.sort_order }]
        : [],
    )
    .sort(
      (a, b) =>
        FOOD_GROUPS.indexOf(a.foodGroup) - FOOD_GROUPS.indexOf(b.foodGroup) ||
        a.sortOrder - b.sortOrder ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
    .map(({ id, name, foodGroup }) => ({ id, name, foodGroup }));

export type PickVerdict =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "count" | "duplicate" | "unknown_food" };

/**
 * The AC-8 rule for one recipe's picks (AC-14): 0, 2, or 3 distinct foods,
 * every one on the list. A recipe that fails is dropped alone.
 */
export function checkRecipePicks(
  foodIds: readonly string[],
  allowedFoodIds: ReadonlySet<string>,
): PickVerdict {
  if (foodIds.some((id) => !allowedFoodIds.has(id))) return { ok: false, reason: "unknown_food" };
  if (!PAIRING_COUNTS.includes(foodIds.length)) return { ok: false, reason: "count" };
  if (new Set(foodIds).size !== foodIds.length) return { ok: false, reason: "duplicate" };
  return { ok: true };
}

/** True when the reply names exactly the batch's recipe ids, each once. */
export function sameIdSet(sent: readonly string[], returned: readonly string[]): boolean {
  if (sent.length !== returned.length) return false;
  const expected = new Set(sent);
  return new Set(returned).size === returned.length && returned.every((id) => expected.has(id));
}

export interface RunCounts {
  readonly considered: number;
  readonly applied: number;
  readonly raced: number;
  readonly failed: number;
  readonly deferred: number;
  readonly two: number;
  readonly three: number;
  readonly none: number;
}

export interface RunTally {
  /** Recipes read from the queue. */
  readonly considered: number;
  /** Recipes never sent because the time budget ran out. */
  readonly deferred: number;
  /** Recipes in batches skipped after retries, plus recipes dropped for bad picks. */
  readonly failed: number;
  /** Valid picks sent to the RPC (or, in a dry run, that would be sent). */
  readonly picks: readonly { readonly id: string; readonly foodIds: readonly string[] }[];
  /** Ids the RPC returned as applied; every pick id in a dry run. */
  readonly appliedIds: readonly string[];
}

/**
 * The AC-13 response counts. `applied` is split into two, three, and none by
 * each applied recipe's pick; `raced` is valid picks the RPC skipped.
 */
export function runCounts(tally: RunTally): RunCounts {
  const appliedSet = new Set(tally.appliedIds);
  const applied = tally.picks.filter((p) => appliedSet.has(p.id));
  return {
    considered: tally.considered,
    applied: applied.length,
    raced: tally.picks.length - applied.length,
    failed: tally.failed,
    deferred: tally.deferred,
    two: applied.filter((p) => p.foodIds.length === 2).length,
    three: applied.filter((p) => p.foodIds.length === 3).length,
    none: applied.filter((p) => p.foodIds.length === 0).length,
  };
}
