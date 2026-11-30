import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { DEFAULT_LOCALE, type Locale } from "./locale";

/** Spec 0070: rows shown before "Show more" (AC-3). */
export const UNLOCK_INGREDIENTS_VISIBLE = 5;
/** Spec 0070: the most rows the ranking returns (AC-3). */
export const UNLOCK_INGREDIENTS_LIMIT = 20;

export interface UnlockPreviewRecipe {
  readonly id: string;
  readonly name: string;
  /** The English recipes.name, only for slugs. */
  readonly baseName: string;
}

export interface UnlockIngredient {
  readonly ingredientId: string;
  readonly name: string;
  readonly unlockCount: number;
  readonly onShoppingList: boolean;
  readonly previewRecipes: readonly UnlockPreviewRecipe[];
}

export interface UnlockIngredientsParams {
  readonly locale?: Locale;
  /** Mocktails only mode or the adult filter (spec 0063): safe recipes only. */
  readonly mocktailsOnly?: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isPreviewRow = (
  value: unknown,
): value is { readonly id: string; readonly name: string; readonly base_name: string } =>
  isRecord(value) &&
  typeof value.id === "string" &&
  typeof value.name === "string" &&
  typeof value.base_name === "string";

/** Parses the RPC's preview_recipes jsonb; anything malformed becomes []. */
export function parseUnlockPreviewRecipes(value: unknown): readonly UnlockPreviewRecipe[] {
  if (!Array.isArray(value) || !value.every(isPreviewRow)) {
    return [];
  }
  return value.map((row) => ({ id: row.id, name: row.name, baseName: row.base_name }));
}

export async function fetchUnlockIngredients(
  client: SupabaseClient<Database>,
  { locale = DEFAULT_LOCALE, mocktailsOnly = false }: UnlockIngredientsParams = {},
): Promise<readonly UnlockIngredient[]> {
  const { data, error } = await client.rpc("rank_unlock_ingredients", {
    result_limit: UNLOCK_INGREDIENTS_LIMIT,
    locale,
    // Omitted when false, as drink ideas does (spec 0063 AC-17).
    ...(mocktailsOnly ? { mocktails_only: true } : {}),
  });

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => ({
    ingredientId: row.ingredient_id,
    name: row.name,
    unlockCount: row.unlock_count,
    onShoppingList: row.on_shopping_list,
    previewRecipes: parseUnlockPreviewRecipes(row.preview_recipes),
  }));
}

/** The preview drinks to show and how many more the ingredient unlocks (AC-5). */
export function splitUnlockPreview(
  previewRecipes: readonly UnlockPreviewRecipe[],
  unlockCount: number,
): { readonly shown: readonly UnlockPreviewRecipe[]; readonly remaining: number } {
  return {
    shown: previewRecipes,
    remaining: Math.max(unlockCount - previewRecipes.length, 0),
  };
}
