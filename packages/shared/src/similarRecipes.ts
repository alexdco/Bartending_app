import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "./database.types";
import { DEFAULT_LOCALE, type Locale } from "./locale";
import type { SaveResult } from "./saveQueue";

/**
 * Spec 0081 AC-17, AC-18: the "Similar drinks" row on recipe pages, from
 * `similar_recipes`. Similarity (taste and ingredient overlap, alcoholic
 * status, plus a small nudge from the caller's taste profile) is computed in
 * SQL; the client never sees a score.
 */

/** AC-17: the row shows up to 6 drinks, with no See more. */
export const SIMILAR_RECIPES_LIMIT = 6;

export interface SimilarDrink {
  readonly id: string;
  readonly name: string;
  /** The English recipes.name, only for slugs (spec 0048 AC-9). */
  readonly baseName: string;
  readonly imageUrl: string | null;
  readonly alcoholicStatus: string;
}

export interface SimilarRecipesParams {
  readonly recipeId: string;
  readonly locale?: Locale;
  /** Mocktails only mode (spec 0063): only safe drinks, boozy ignored. */
  readonly mocktailsOnly?: boolean;
  readonly pageLimit?: number;
}

export type SimilarRecipesResult = SaveResult<readonly SimilarDrink[], "unknown">;

type SimilarRecipesArgs = Database["public"]["Functions"]["similar_recipes"]["Args"];

/** The RPC arguments; `mocktails_only` is omitted when false, like every list. */
export function similarRecipesArgs({
  recipeId,
  locale = DEFAULT_LOCALE,
  mocktailsOnly = false,
  pageLimit = SIMILAR_RECIPES_LIMIT,
}: SimilarRecipesParams): SimilarRecipesArgs {
  return {
    p_recipe_id: recipeId,
    page_limit: pageLimit,
    locale,
    ...(mocktailsOnly ? { mocktails_only: true } : {}),
  };
}

/** AC-21: the query key; `tasteKey` refetches it after a profile change. */
export function similarRecipesQueryKey(
  recipeId: string,
  locale: Locale,
  mocktailsOnly: boolean,
  tasteKey: string,
) {
  return ["similar-recipes", recipeId, locale, { mocktailsOnly, tasteKey }] as const;
}

/** An unknown or deleted recipe id is an empty list, never an error. */
export async function fetchSimilarRecipes(
  client: SupabaseClient<Database>,
  params: SimilarRecipesParams,
): Promise<SimilarRecipesResult> {
  const { data, error } = await client.rpc("similar_recipes", similarRecipesArgs(params));
  if (error) return { ok: false, error: "unknown", cause: error };
  return {
    ok: true,
    value: (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      baseName: row.base_name,
      imageUrl: row.image_url,
      alcoholicStatus: row.alcoholic_status,
    })),
  };
}
