import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { DEFAULT_LOCALE, type Locale } from "./locale";
import { pantrySyrupFromRow, type PantrySyrup } from "./homemadeSyrup";

export interface PantryItem {
  ingredientId: string;
  name: string;
  /** Homemade syrup tracking (spec 0082); null when the ingredient isn't trackable. */
  syrup: PantrySyrup | null;
}

export async function fetchPantryItems(
  client: SupabaseClient<Database>,
  locale: Locale = DEFAULT_LOCALE,
  { mocktailsOnly = false }: { mocktailsOnly?: boolean } = {},
): Promise<PantryItem[]> {
  // Mocktails only mode hides rows outside the visible ingredients; they stay
  // stored (spec 0063 AC-7). Omitted when false (AC-17).
  const { data, error } = await client.rpc("fetch_pantry_items", {
    p_locale: locale,
    ...(mocktailsOnly ? { p_mocktails_only: true } : {}),
  });

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => ({
    ingredientId: row.ingredient_id,
    name: row.name,
    // The generated types mark these non null; they are null with no batch
    // or no kind, so they're read as nullable.
    syrup: pantrySyrupFromRow({
      syrup_kind: (row.syrup_kind as string | null | undefined) ?? null,
      made_on: (row.made_on as string | null | undefined) ?? null,
      variant: (row.variant as string | null | undefined) ?? null,
    }),
  }));
}

export async function addPantryItem(
  client: SupabaseClient<Database>,
  ingredientId: string,
): Promise<void> {
  const { data: sessionData, error: sessionError } = await client.auth.getSession();

  if (sessionError) {
    throw sessionError;
  }

  const userId = sessionData.session?.user.id;

  if (!userId) {
    throw new Error("No active session; cannot add a pantry item.");
  }

  const { error } = await client
    .from("pantry_items")
    .upsert(
      { user_id: userId, ingredient_id: ingredientId },
      { onConflict: "user_id,ingredient_id", ignoreDuplicates: true },
    );

  if (error) {
    throw error;
  }
}

/** The most ingredients one shelf scan can add (spec 0074 AC-13). */
export const MAX_PANTRY_BATCH = 30;

/**
 * Adds several ingredients in one upsert (spec 0074 AC-6). Rows already in the
 * pantry are left alone: `ignoreDuplicates` must stay, since `pantry_items`
 * deliberately has no update policy.
 */
export async function addPantryItems(
  client: SupabaseClient<Database>,
  ingredientIds: readonly string[],
): Promise<void> {
  const unique = [...new Set(ingredientIds)];
  if (unique.length === 0) return;
  if (unique.length > MAX_PANTRY_BATCH) {
    throw new Error(`At most ${MAX_PANTRY_BATCH} pantry items can be added at once.`);
  }

  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) {
    throw sessionError;
  }

  const userId = sessionData.session?.user.id;
  if (!userId) {
    throw new Error("No active session; cannot add pantry items.");
  }

  const { error } = await client.from("pantry_items").upsert(
    unique.map((ingredientId) => ({ user_id: userId, ingredient_id: ingredientId })),
    { onConflict: "user_id,ingredient_id", ignoreDuplicates: true },
  );

  if (error) {
    throw error;
  }
}

export async function removePantryItem(
  client: SupabaseClient<Database>,
  ingredientId: string,
): Promise<void> {
  const { error } = await client.from("pantry_items").delete().eq("ingredient_id", ingredientId);

  if (error) {
    throw error;
  }
}

export interface IngredientSearchResult {
  id: string;
  name: string;
}

export interface SearchIngredientsOptions {
  /**
   * Offer staples (Ice, Water). False for the pantry and shopping list,
   * which never hold a staple; true for recipe forms (spec 0036, AC-10, AC-13).
   */
  includeStaples?: boolean;
  /** Mocktails only mode (spec 0063 AC-7): only mocktail visible ingredients. */
  mocktailsOnly?: boolean;
}

export async function searchIngredients(
  client: SupabaseClient<Database>,
  query: string,
  resultLimit = 20,
  locale: Locale = DEFAULT_LOCALE,
  { includeStaples = false, mocktailsOnly = false }: SearchIngredientsOptions = {},
): Promise<IngredientSearchResult[]> {
  const { data, error } = await client.rpc("search_ingredients", {
    query,
    result_limit: resultLimit,
    locale,
    include_staples: includeStaples,
    // Mocktails only mode (spec 0063); omitted when false (AC-17).
    ...(mocktailsOnly ? { mocktails_only: true } : {}),
  });

  if (error) {
    throw error;
  }

  return data ?? [];
}
