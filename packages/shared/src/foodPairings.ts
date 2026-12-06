/**
 * Food pairing suggestions (spec 0085): the fixed sets, the parser for the
 * `food_pairings` field `fetch_recipe_detail` returns, the selection rule the
 * admin form and both scripts share, and the food list read.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

/** Mirrored by `pairing_foods_food_group_check`. Never shown on the recipe page. */
export const FOOD_GROUPS = ["snack", "cheese", "seafood", "meat", "vegetarian", "dessert"] as const;

export type FoodGroup = (typeof FOOD_GROUPS)[number];

export const isFoodGroup = (value: unknown): value is FoodGroup =>
  typeof value === "string" && (FOOD_GROUPS as readonly string[]).includes(value);

/** A recipe has 0, 2, or 3 pairings (AC-10). */
export const PAIRING_COUNTS: readonly number[] = [0, 2, 3];

/** One ranked food on a recipe, its name already in the page locale (AC-2). */
export interface RecipeFoodPairing {
  readonly id: string;
  readonly name: string;
  /** 1 based rank; position 1 shows first. */
  readonly position: number;
}

/** One food from the shared list, as the admin picker shows it (AC-9). */
export interface PairingFood {
  readonly id: string;
  /** The English name. */
  readonly name: string;
  readonly foodGroup: FoodGroup;
  readonly sortOrder: number;
}

export type PairingFoodsResult =
  | { readonly ok: true; readonly value: readonly PairingFood[] }
  | { readonly ok: false; readonly error: "unknown"; readonly cause?: unknown };

export type PairingSelectionResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: "count" | "duplicate" };

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const isPosition = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1;

const toRecipeFoodPairing = (raw: unknown): RecipeFoodPairing | null => {
  if (raw === null || typeof raw !== "object") return null;
  const { id, name, position } = raw as Record<string, unknown>;
  return isNonEmptyString(id) && isNonEmptyString(name) && isPosition(position)
    ? { id, name, position }
    : null;
};

/**
 * The raw `food_pairings` value to a ranked list. A malformed element is
 * dropped alone; anything that is not an array reads as no pairings, so the
 * section simply does not render (AC-1).
 */
export function parseRecipeFoodPairings(value: unknown): readonly RecipeFoodPairing[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(toRecipeFoodPairing)
    .filter((pairing): pairing is RecipeFoodPairing => pairing !== null)
    .sort((a, b) => a.position - b.position);
}

/** 0, 2, or 3 distinct ids (AC-9, AC-10). Order is the rank and is not checked here. */
export function validatePairingSelection(ids: readonly string[]): PairingSelectionResult {
  if (!PAIRING_COUNTS.includes(ids.length)) return { ok: false, reason: "count" };
  if (new Set(ids).size !== ids.length) return { ok: false, reason: "duplicate" };
  return { ok: true };
}

const groupIndex = (group: FoodGroup): number => FOOD_GROUPS.indexOf(group);

const comparePairingFoods = (a: PairingFood, b: PairingFood): number =>
  groupIndex(a.foodGroup) - groupIndex(b.foodGroup) ||
  a.sortOrder - b.sortOrder ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const toPairingFood = (row: {
  readonly id: string;
  readonly name: string;
  readonly food_group: string;
  readonly sort_order: number;
}): PairingFood | null =>
  isFoodGroup(row.food_group)
    ? { id: row.id, name: row.name, foodGroup: row.food_group, sortOrder: row.sort_order }
    : null;

/** Sorts a food list by `FOOD_GROUPS` order, then `sort_order`, then id. */
export const sortPairingFoods = (foods: readonly PairingFood[]): readonly PairingFood[] =>
  [...foods].sort(comparePairingFoods);

/** The whole food list, grouped order (AC-9). A request error is returned, not thrown. */
export async function fetchPairingFoods(
  client: SupabaseClient<Database>,
): Promise<PairingFoodsResult> {
  try {
    const { data, error } = await client
      .from("pairing_foods")
      .select("id, name, food_group, sort_order");
    if (error) return { ok: false, error: "unknown", cause: error };
    const foods = (data ?? [])
      .map(toPairingFood)
      .filter((food): food is PairingFood => food !== null);
    return { ok: true, value: sortPairingFoods(foods) };
  } catch (cause) {
    return { ok: false, error: "unknown", cause };
  }
}
