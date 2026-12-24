import type { SupabaseClient } from "@supabase/supabase-js";
import type { BarServiceData, BartenderSearchResult } from "./bar";
import type { Database } from "./database.types";

// The search result part of spec 0023 AC-10: a bartender search result whose
// recipe uses at least one ingredient 86'd at the current bar gets a warning
// marker. Source (0023-bar-data-model.md, value sourcing table):
// bar_ingredient_stock.is_86d joined against the recipe's ingredient list.
// House recipe ingredients come from the bar's service data snapshot; catalog
// recipe ingredients come from a recipe_ingredients lookup.

/** The ingredient ids currently 86'd at the bar, from its service data. */
export function eightySixedIngredientIds(
  serviceData: Pick<BarServiceData, "stock86">,
): readonly string[] {
  return serviceData.stock86.filter((entry) => entry.is86d).map((entry) => entry.ingredientId);
}

/** The ids of catalog (kind "recipe") results, deduplicated and sorted for a stable query key. */
export function catalogResultIds(results: readonly BartenderSearchResult[]): readonly string[] {
  return [
    ...new Set(results.filter((result) => result.kind === "recipe").map((result) => result.id)),
  ].sort();
}

export interface SearchResult86Input {
  readonly results: readonly BartenderSearchResult[];
  readonly serviceData: Pick<BarServiceData, "stock86" | "houseRecipes">;
  /** Catalog recipe ids known to use at least one 86'd ingredient. */
  readonly catalogRecipeIdsUsing86: readonly string[];
}

/** A result's key in the marked set: kind plus id, since a house recipe and a catalog recipe can share an id space. */
export function searchResultKey(result: Pick<BartenderSearchResult, "kind" | "id">): string {
  return `${result.kind}:${result.id}`;
}

/**
 * The keys (see searchResultKey) of the results that use an 86'd ingredient.
 * A house recipe not in this bar's snapshot is left unmarked: the 86 list
 * belongs to the current bar only.
 */
export function searchResultsUsing86(input: SearchResult86Input): ReadonlySet<string> {
  const stock86Ids = new Set(eightySixedIngredientIds(input.serviceData));

  if (stock86Ids.size === 0) {
    return new Set();
  }

  const catalogIds = new Set(input.catalogRecipeIdsUsing86);
  const houseRecipesUsing86 = new Set(
    input.serviceData.houseRecipes
      .filter((recipe) =>
        recipe.ingredients.some((ingredient) => stock86Ids.has(ingredient.ingredientId)),
      )
      .map((recipe) => recipe.id),
  );

  return new Set(
    input.results
      .filter((result) =>
        result.kind === "bar_recipe"
          ? houseRecipesUsing86.has(result.id)
          : catalogIds.has(result.id),
      )
      .map(searchResultKey),
  );
}

/**
 * Which of the given catalog recipes use at least one of the given
 * ingredients. recipe_ingredients is readable by anon and authenticated, so
 * this is a plain filtered select. Empty input short circuits with no request.
 */
export async function fetchRecipeIdsUsingIngredients(
  client: SupabaseClient<Database>,
  recipeIds: readonly string[],
  ingredientIds: readonly string[],
): Promise<readonly string[]> {
  if (recipeIds.length === 0 || ingredientIds.length === 0) {
    return [];
  }

  const { data, error } = await client
    .from("recipe_ingredients")
    .select("recipe_id")
    .in("recipe_id", [...recipeIds])
    .in("ingredient_id", [...ingredientIds]);

  if (error) {
    throw error;
  }

  return [...new Set((data ?? []).map((row) => row.recipe_id))];
}
