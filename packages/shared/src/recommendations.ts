import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { DEFAULT_LOCALE, type Locale } from "./locale";

export interface RecommendedRecipe {
  id: string;
  name: string;
  /** The English recipes.name, only for slugs (spec 0048 AC-9). */
  baseName: string;
  imageUrl: string | null;
  alcoholicStatus: string;
  score: number;
  /**
   * True for the A to Z rows recommend_recipes returns when the caller has no
   * signals at all, so home can treat an all fallback page as empty (spec 0038
   * AC-4). A database without the column yet reads as false.
   */
  isFallback: boolean;
}

/**
 * Home's "no recommendations" test (spec 0038 AC-4): nothing came back, or
 * only the A to Z fallback, which is not a recommendation.
 */
export const hasNoRealRecommendations = (recipes: readonly RecommendedRecipe[]): boolean =>
  recipes.every((recipe) => recipe.isFallback);

export interface RecipeRecommendationsParams {
  recentRecipeIds?: string[];
  currentRecipeId?: string;
  pageLimit?: number;
  pageOffset?: number;
  locale?: Locale;
  /** Mocktails only mode (spec 0063): only mocktail safe candidates. */
  mocktailsOnly?: boolean;
}

export const RECOMMENDATIONS_PAGE_SIZE = 20;

export async function fetchRecipeRecommendations(
  client: SupabaseClient<Database>,
  {
    recentRecipeIds = [],
    currentRecipeId,
    pageLimit = RECOMMENDATIONS_PAGE_SIZE,
    pageOffset = 0,
    locale = DEFAULT_LOCALE,
    mocktailsOnly = false,
  }: RecipeRecommendationsParams = {},
): Promise<RecommendedRecipe[]> {
  const { data, error } = await client.rpc("recommend_recipes", {
    recent_recipe_ids: recentRecipeIds,
    current_recipe_id: currentRecipeId,
    page_limit: pageLimit,
    page_offset: pageOffset,
    locale,
    // Omitted when false, so adult calls are unchanged (spec 0063 AC-17).
    ...(mocktailsOnly ? { mocktails_only: true } : {}),
  });

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    imageUrl: row.image_url,
    alcoholicStatus: row.alcoholic_status,
    baseName: row.base_name,
    score: row.score,
    isFallback: row.is_fallback === true,
  }));
}
