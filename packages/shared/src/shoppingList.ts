import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { BATCH_UNITS, type BatchUnit } from "./batch";
import { DEFAULT_LOCALE, type Locale } from "./locale";
import { COUNTED_UNITS, type CountedUnit } from "./units";

/**
 * A shopping list row. The quantity fields are a snapshot written by a party
 * plan send (spec 0072 AC-10, AC-11); a row added by hand has all of them null.
 */
export interface ShoppingListItem {
  ingredientId: string;
  name: string;
  amountMl: number | null;
  amountUnit: BatchUnit | null;
  bottleMl: number | null;
  count: number | null;
  countUnit: CountedUnit | null;
  partyPlanId: string | null;
  /** The linked plan's name while the plan exists. */
  partyPlanName: string | null;
}

function toBatchUnit(value: string | null): BatchUnit | null {
  return value !== null && (BATCH_UNITS as readonly string[]).includes(value)
    ? (value as BatchUnit)
    : null;
}

function toCountedUnit(value: string | null): CountedUnit | null {
  return value !== null && (COUNTED_UNITS as readonly string[]).includes(value)
    ? (value as CountedUnit)
    : null;
}

/** Numeric columns can arrive as strings; a missing or non finite value is null. */
function toNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function fetchShoppingListItems(
  client: SupabaseClient<Database>,
  locale: Locale = DEFAULT_LOCALE,
  { mocktailsOnly = false }: { mocktailsOnly?: boolean } = {},
): Promise<ShoppingListItem[]> {
  // Mocktails only mode hides rows outside the visible ingredients; they stay
  // stored (spec 0063 AC-7). Omitted when false (AC-17).
  const { data, error } = await client.rpc("fetch_shopping_list_items", {
    p_locale: locale,
    ...(mocktailsOnly ? { p_mocktails_only: true } : {}),
  });

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => {
    const amountMl = toNumber(row.amount_ml);
    const amountUnit = toBatchUnit(row.amount_unit ?? null);
    const count = toNumber(row.count);
    const countUnit = toCountedUnit(row.count_unit ?? null);
    const hasAmount = amountMl !== null && amountUnit !== null;
    const hasCount = count !== null && countUnit !== null;
    const partyPlanId = row.party_plan_id ?? null;
    return {
      ingredientId: row.ingredient_id,
      name: row.name,
      amountMl: hasAmount ? amountMl : null,
      amountUnit: hasAmount ? amountUnit : null,
      bottleMl: hasAmount ? toNumber(row.bottle_ml) : null,
      count: hasCount ? count : null,
      countUnit: hasCount ? countUnit : null,
      partyPlanId,
      partyPlanName: partyPlanId !== null ? (row.party_plan_name ?? null) : null,
    };
  });
}

export async function addShoppingListItem(
  client: SupabaseClient<Database>,
  ingredientId: string,
): Promise<void> {
  const { data: sessionData, error: sessionError } = await client.auth.getSession();

  if (sessionError) {
    throw sessionError;
  }

  const userId = sessionData.session?.user.id;

  if (!userId) {
    throw new Error("No active session; cannot add a shopping list item.");
  }

  const { error } = await client
    .from("shopping_list_items")
    .upsert(
      { user_id: userId, ingredient_id: ingredientId },
      { onConflict: "user_id,ingredient_id", ignoreDuplicates: true },
    );

  if (error) {
    throw error;
  }
}

/**
 * Adds several ingredients in one multi row upsert, so it adds them all or
 * none (spec 0077 AC-11). Ids are deduplicated; an empty list is a no op.
 */
export async function addShoppingListItems(
  client: SupabaseClient<Database>,
  ingredientIds: readonly string[],
): Promise<void> {
  const unique = [...new Set(ingredientIds)];
  if (unique.length === 0) {
    return;
  }

  const { data: sessionData, error: sessionError } = await client.auth.getSession();

  if (sessionError) {
    throw sessionError;
  }

  const userId = sessionData.session?.user.id;

  if (!userId) {
    throw new Error("No active session; cannot add shopping list items.");
  }

  const { error } = await client.from("shopping_list_items").upsert(
    unique.map((ingredientId) => ({ user_id: userId, ingredient_id: ingredientId })),
    { onConflict: "user_id,ingredient_id", ignoreDuplicates: true },
  );

  if (error) {
    throw error;
  }
}

export async function removeShoppingListItem(
  client: SupabaseClient<Database>,
  ingredientId: string,
): Promise<void> {
  const { error } = await client
    .from("shopping_list_items")
    .delete()
    .eq("ingredient_id", ingredientId);

  if (error) {
    throw error;
  }
}

export async function buyShoppingListItem(
  client: SupabaseClient<Database>,
  ingredientId: string,
): Promise<void> {
  const { error } = await client.rpc("buy_shopping_list_item", {
    p_ingredient_id: ingredientId,
  });

  if (error) {
    throw error;
  }
}

/** A row added by hand: no quantity and no plan link, exactly as before spec 0072 (AC-11). */
export function plainShoppingListItem(ingredientId: string, name: string): ShoppingListItem {
  return {
    ingredientId,
    name,
    amountMl: null,
    amountUnit: null,
    bottleMl: null,
    count: null,
    countUnit: null,
    partyPlanId: null,
    partyPlanName: null,
  };
}
