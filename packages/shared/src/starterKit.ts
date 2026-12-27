import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { DEFAULT_LOCALE, type Locale } from "./locale";
import {
  budgetCap,
  isPriceTier,
  isWithinBudget,
  type PriceTier,
  type StarterKitBudget,
} from "./priceTier";

/** Spec 0077 AC-9: the kit size range and default. */
export const STARTER_KIT_MIN_SIZE = 3;
export const STARTER_KIT_MAX_SIZE = 12;
export const STARTER_KIT_DEFAULT_SIZE = 6;
/** Spec 0077 AC-8: drinks shown when a row expands. */
export const STARTER_KIT_PREVIEW_COUNT = 3;

export interface StarterKitRecipe {
  readonly id: string;
  readonly name: string;
  /** The English recipes.name, only for slugs. */
  readonly baseName: string;
  readonly fameScore: number | null;
  /** Distinct non staple ingredient ids this recipe needs, for the kit's mode. */
  readonly ingredientIds: readonly string[];
}

export interface StarterKitIngredient {
  readonly id: string;
  readonly name: string;
  readonly baseName: string;
  /** Spec 0106 AC-5: null when not reviewed yet (or the payload's value is invalid). */
  readonly priceTier: PriceTier | null;
}

export interface StarterKitCatalog {
  readonly recipes: readonly StarterKitRecipe[];
  readonly ingredients: readonly StarterKitIngredient[];
}

export interface StarterKitCompletedRecipe {
  readonly id: string;
  readonly name: string;
  readonly baseName: string;
}

export interface StarterKitRow {
  /** 1 based position in the kit. */
  readonly rank: number;
  readonly ingredientId: string;
  readonly name: string;
  /** Spec 0106 AC-7: the bottle's tier, shown as a word; null shows none. */
  readonly priceTier: PriceTier | null;
  /** Counted recipes this pick made makeable (AC-7). */
  readonly addedCount: number;
  /** Makeable counted recipes after this pick: baseline plus every completion so far. */
  readonly runningTotal: number;
  /** AC-6: not yet makeable recipes this zero gain pick appears in; null when addedCount > 0. */
  readonly closerCount: number | null;
  /**
   * Every recipe this pick completed, sorted per AC-8. The personal kit shows
   * the first 3; the public best starter bottles page (spec 0095) the first 6.
   */
  readonly completedRecipes: readonly StarterKitCompletedRecipe[];
}

export interface StarterKit {
  /** Pantry ids that are in the catalog's ingredient list. */
  readonly ownedCount: number;
  readonly baselineCount: number;
  readonly totalCount: number;
  /** True when the pantry already makes every counted recipe (total 0 included). */
  readonly complete: boolean;
  /** Up to STARTER_KIT_MAX_SIZE rows; the UI shows rows.slice(0, size). */
  readonly rows: readonly StarterKitRow[];
  /**
   * Spec 0106 AC-12: why the pick ended. `allCovered` when every counted
   * recipe is makeable, `budget` when every recipe reachable under the cap is,
   * else null (the list reached STARTER_KIT_MAX_SIZE rows).
   */
  readonly stoppedBy: "allCovered" | "budget" | null;
}

export interface StarterKitCatalogParams {
  readonly locale?: Locale;
  /** Mocktails only mode or the adult filter (spec 0063): the mocktail kit. */
  readonly mocktailsOnly?: boolean;
}

// ---------------------------------------------------------------------------
// Parsing the RPC's jsonb (malformed entries are dropped, never cast).

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isStringArray = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

function parseIngredient(value: unknown): StarterKitIngredient | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.name !== "string" ||
    typeof value.base_name !== "string"
  ) {
    return null;
  }
  return {
    id: value.id,
    name: value.name,
    baseName: value.base_name,
    priceTier: isPriceTier(value.price_tier) ? value.price_tier : null,
  };
}

function parseRecipe(value: unknown): StarterKitRecipe | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.name !== "string" ||
    typeof value.base_name !== "string" ||
    !isStringArray(value.ingredient_ids) ||
    value.ingredient_ids.length === 0
  ) {
    return null;
  }
  const fame = value.fame_score;
  if (fame !== null && fame !== undefined && (typeof fame !== "number" || !Number.isFinite(fame))) {
    return null;
  }
  return {
    id: value.id,
    name: value.name,
    baseName: value.base_name,
    fameScore: typeof fame === "number" ? fame : null,
    ingredientIds: [...new Set(value.ingredient_ids)],
  };
}

const compact = <T>(items: readonly (T | null)[]): readonly T[] =>
  items.filter((item): item is T => item !== null);

/**
 * Parses the starter_kit_catalog jsonb. A recipe that names an ingredient the
 * list does not carry is dropped too, so every recipe can be completed.
 */
export function parseStarterKitCatalog(value: unknown): StarterKitCatalog {
  if (!isRecord(value)) {
    return { recipes: [], ingredients: [] };
  }
  const rawIngredients = Array.isArray(value.ingredients) ? value.ingredients : [];
  const rawRecipes = Array.isArray(value.recipes) ? value.recipes : [];
  const ingredients = compact(rawIngredients.map(parseIngredient)).filter(
    (ingredient, index, all) => all.findIndex((other) => other.id === ingredient.id) === index,
  );
  const known = new Set(ingredients.map((ingredient) => ingredient.id));
  const recipes = compact(rawRecipes.map(parseRecipe)).filter((recipe) =>
    recipe.ingredientIds.every((id) => known.has(id)),
  );
  return { recipes, ingredients };
}

export async function fetchStarterKitCatalog(
  client: SupabaseClient<Database>,
  { locale = DEFAULT_LOCALE, mocktailsOnly = false }: StarterKitCatalogParams = {},
): Promise<StarterKitCatalog> {
  const { data, error } = await client.rpc("starter_kit_catalog", {
    locale,
    // Omitted when false, as drink ideas does (spec 0063 AC-17).
    ...(mocktailsOnly ? { mocktails_only: true } : {}),
  });

  if (error) {
    throw error;
  }

  return parseStarterKitCatalog(data);
}

// ---------------------------------------------------------------------------
// The size param (AC-9).

const SIZE_PATTERN = /^\d+$/;

/** A single all digit value from 3 to 12; anything else (missing, repeated, 6.5, 1e1, " 7") is 6. */
export function parseStarterKitSize(value: string | readonly string[] | null | undefined): number {
  if (typeof value !== "string" || !SIZE_PATTERN.test(value)) {
    return STARTER_KIT_DEFAULT_SIZE;
  }
  const size = Number(value);
  return size >= STARTER_KIT_MIN_SIZE && size <= STARTER_KIT_MAX_SIZE
    ? size
    : STARTER_KIT_DEFAULT_SIZE;
}

/** Clamps a stepper result into the size range. */
export function clampStarterKitSize(size: number): number {
  return Math.min(Math.max(Math.trunc(size), STARTER_KIT_MIN_SIZE), STARTER_KIT_MAX_SIZE);
}

// ---------------------------------------------------------------------------
// The greedy pick (AC-2 to AC-7).

export interface BuildStarterKitInput {
  readonly catalog: StarterKitCatalog;
  readonly pantryIngredientIds: readonly string[];
  readonly locale: Locale;
  /** Spec 0106 AC-9: the price range choice; `any` (the default) is the spec 0077 kit. */
  readonly budget?: StarterKitBudget;
}

interface Score {
  readonly ingredient: StarterKitIngredient;
  /** Recipe indexes this pick would complete (AC-5) or appears in (AC-6). */
  readonly recipeIndexes: readonly number[];
  readonly fameSum: number;
}

interface StepState {
  readonly covered: ReadonlySet<string>;
  readonly makeable: ReadonlySet<number>;
  readonly rows: readonly StarterKitRow[];
}

const fameOf = (recipe: StarterKitRecipe): number => recipe.fameScore ?? 0;

/** AC-8: fame descending with nulls last, then localized name, then id. */
function comparePreview(locale: Locale) {
  return (a: StarterKitRecipe, b: StarterKitRecipe): number => {
    if (a.fameScore !== b.fameScore) {
      if (a.fameScore === null) return 1;
      if (b.fameScore === null) return -1;
      return b.fameScore - a.fameScore;
    }
    const byName = a.name.localeCompare(b.name, locale);
    if (byName !== 0) return byName;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  };
}

/** AC-5 and AC-6 order: more recipes, then higher fame sum, then name, then id. */
function compareScores(locale: Locale) {
  return (a: Score, b: Score): number => {
    if (a.recipeIndexes.length !== b.recipeIndexes.length) {
      return b.recipeIndexes.length - a.recipeIndexes.length;
    }
    if (a.fameSum !== b.fameSum) {
      return b.fameSum - a.fameSum;
    }
    const byName = a.ingredient.name.localeCompare(b.ingredient.name, locale);
    if (byName !== 0) return byName;
    return a.ingredient.id < b.ingredient.id ? -1 : a.ingredient.id > b.ingredient.id ? 1 : 0;
  };
}

const best = <T>(items: readonly T[], compare: (a: T, b: T) => number): T | undefined =>
  items.reduce<T | undefined>(
    (winner, item) => (winner === undefined || compare(item, winner) < 0 ? item : winner),
    undefined,
  );

/**
 * Greedy set cover over the counted recipes, seeded with the pantry. Pure and
 * deterministic for the same catalog, pantry, locale, and budget. Always
 * computes up to STARTER_KIT_MAX_SIZE rows; the size never enters here (AC-9).
 *
 * Spec 0106 AC-9: under a cap, only within budget bottles are candidates and
 * only reachable recipes (every line owned or within budget) are open, so the
 * pick never chases a drink it cannot finish. The baseline, running totals,
 * and totalCount still count every counted recipe. With no cap the tier is
 * never read and the result is the spec 0077 kit (AC-10).
 */
export function buildStarterKit({
  catalog,
  pantryIngredientIds,
  locale,
  budget = "any",
}: BuildStarterKitInput): StarterKit {
  const { recipes, ingredients } = catalog;
  const catalogIds = new Set(ingredients.map((ingredient) => ingredient.id));
  const owned = new Set(pantryIngredientIds.filter((id) => catalogIds.has(id)));

  // Inverted index: ingredient id -> indexes of the recipes that need it.
  const lines = recipes.flatMap((recipe, recipeIndex) =>
    recipe.ingredientIds.map((id) => ({ id, recipeIndex })),
  );
  const recipesByIngredient: ReadonlyMap<string, readonly number[]> = new Map(
    ingredients.map((ingredient) => [
      ingredient.id,
      lines.filter((line) => line.id === ingredient.id).map((line) => line.recipeIndex),
    ]),
  );

  const isMakeable = (
    recipe: StarterKitRecipe,
    covered: ReadonlySet<string>,
    pick?: string,
  ): boolean => recipe.ingredientIds.every((id) => id === pick || covered.has(id));

  const baseline = new Set(
    recipes.flatMap((recipe, index) => (isMakeable(recipe, owned) ? [index] : [])),
  );

  const cap = budgetCap(budget);
  // Null means no cap: every ingredient is allowed and every recipe reachable.
  const allowed: ReadonlySet<string> | null =
    cap === null
      ? null
      : new Set(
          ingredients
            .filter((ingredient) => isWithinBudget(ingredient.priceTier, cap))
            .map((ingredient) => ingredient.id),
        );
  const reachable: ReadonlySet<number> | null =
    allowed === null
      ? null
      : new Set(
          recipes.flatMap((recipe, index) =>
            recipe.ingredientIds.every((id) => owned.has(id) || allowed.has(id)) ? [index] : [],
          ),
        );
  // Baseline and completed recipes are always reachable, so makeable stays a subset.
  const reachableCount = reachable?.size ?? recipes.length;

  const byScore = compareScores(locale);
  const byPreview = comparePreview(locale);

  const scoreFor = (ingredient: StarterKitIngredient, recipeIndexes: readonly number[]): Score => ({
    ingredient,
    recipeIndexes,
    fameSum: recipeIndexes.reduce((sum, index) => sum + fameOf(recipes[index]!), 0),
  });

  const step = (state: StepState): StepState | null => {
    if (state.makeable.size === reachableCount) {
      return null;
    }
    const candidates = ingredients.filter(
      (ingredient) =>
        !state.covered.has(ingredient.id) && (allowed === null || allowed.has(ingredient.id)),
    );
    const open = (ingredient: StarterKitIngredient): readonly number[] =>
      (recipesByIngredient.get(ingredient.id) ?? []).filter(
        (index) => !state.makeable.has(index) && (reachable === null || reachable.has(index)),
      );

    const completing = candidates.map((ingredient) =>
      scoreFor(
        ingredient,
        open(ingredient).filter((index) =>
          isMakeable(recipes[index]!, state.covered, ingredient.id),
        ),
      ),
    );
    const gain = best(
      completing.filter((score) => score.recipeIndexes.length > 0),
      byScore,
    );
    const pick =
      gain ??
      best(
        // AC-9: never a bottle in no open recipe. With no cap the best always
        // has one (an open recipe has an uncovered line), so AC-10 holds.
        candidates
          .map((ingredient) => scoreFor(ingredient, open(ingredient)))
          .filter((score) => score.recipeIndexes.length > 0),
        byScore,
      );
    if (pick === undefined) {
      return null;
    }

    const completed = gain?.recipeIndexes ?? [];
    const makeable = new Set([...state.makeable, ...completed]);
    const row: StarterKitRow = {
      rank: state.rows.length + 1,
      ingredientId: pick.ingredient.id,
      name: pick.ingredient.name,
      priceTier: pick.ingredient.priceTier,
      addedCount: completed.length,
      runningTotal: makeable.size,
      closerCount: gain === undefined ? pick.recipeIndexes.length : null,
      completedRecipes: completed
        .map((index) => recipes[index]!)
        .slice()
        .sort(byPreview)
        .map(({ id, name, baseName }) => ({ id, name, baseName })),
    };
    return {
      covered: new Set([...state.covered, pick.ingredient.id]),
      makeable,
      rows: [...state.rows, row],
    };
  };

  const run = (state: StepState): StepState => {
    if (state.rows.length >= STARTER_KIT_MAX_SIZE) {
      return state;
    }
    const next = step(state);
    return next === null ? state : run(next);
  };

  const final = run({ covered: owned, makeable: baseline, rows: [] });

  // AC-12: from the final state, after the loop.
  const stoppedBy: StarterKit["stoppedBy"] =
    final.makeable.size === recipes.length
      ? "allCovered"
      : final.makeable.size === reachableCount
        ? "budget"
        : null;

  return {
    ownedCount: owned.size,
    baselineCount: baseline.size,
    totalCount: recipes.length,
    complete: baseline.size === recipes.length,
    rows: final.rows,
    stoppedBy,
  };
}

/**
 * The preview drinks to show and how many more the row completed (AC-8).
 * `count` defaults to the personal kit's 3; the public best starter bottles
 * page (spec 0095 AC-4) passes 6.
 */
export function splitStarterKitPreview(
  row: StarterKitRow,
  count: number = STARTER_KIT_PREVIEW_COUNT,
): {
  readonly shown: readonly StarterKitCompletedRecipe[];
  readonly remaining: number;
} {
  return {
    shown: row.completedRecipes.slice(0, count),
    remaining: Math.max(row.completedRecipes.length - count, 0),
  };
}
