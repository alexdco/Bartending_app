import type { RecipeDetail } from "@bartendingapp/shared";

function recipeCategory(alcoholicStatus: string): string {
  if (alcoholicStatus === "alcoholic" || alcoholicStatus === "optional") {
    return "Cocktail";
  }
  if (alcoholicStatus === "non_alcoholic") {
    return "Mocktail";
  }
  return "Drink";
}

/**
 * `basedOnUrl` is the canonical URL of the original a community recipe riffs
 * on, given only while that original is visible (spec 0083 AC-17).
 */
export function buildRecipeJsonLd(
  recipe: RecipeDetail,
  canonicalUrl: string,
  basedOnUrl: string | null = null,
) {
  if (!recipe.imageUrl) {
    return null;
  }

  return {
    "@context": "https://schema.org",
    "@type": "Recipe",
    name: recipe.name,
    image: [recipe.imageUrl],
    url: canonicalUrl,
    recipeIngredient: recipe.ingredients.map((ingredient) =>
      ingredient.measure ? `${ingredient.measure} ${ingredient.name}` : ingredient.name,
    ),
    recipeInstructions: recipe.instructions,
    recipeCategory: recipeCategory(recipe.alcoholicStatus),
    // Spec 0064 AC-16: only a community recipe with a named author.
    ...(recipe.credit?.kind === "named"
      ? { author: { "@type": "Person", name: recipe.credit.name } }
      : {}),
    ...(basedOnUrl ? { isBasedOn: basedOnUrl } : {}),
  };
}
