import { canonicalGlass, canonicalIngredientName } from "@bartendingapp/shared/catalog-names";
import { parseMeasure } from "@bartendingapp/shared/units";
import type { CustomRecipe } from "./customRecipesSchema";
import { sourceHash } from "./sourceHash";

/** One custom recipe as the `import_custom_recipes` RPC payload row. Pure. */
export function toCustomRecipePayload(recipe: CustomRecipe) {
  const fields = {
    sourceId: `custom:${recipe.slug}`,
    name: recipe.name,
    instructions: recipe.instructions,
    imageUrl: recipe.imageUrl,
    imageOrigin: recipe.imageUrl ? "external_hotlink" : null,
    // Same casing as the catalog import and admin saves (spec 0036), so the
    // shared ingredient rows never flip names between imports.
    glass: canonicalGlass(recipe.glass),
    alcoholicStatus: recipe.alcoholicStatus,
    ingredients: recipe.ingredients.map((ingredient, index) => {
      const parsed = parseMeasure(ingredient.measure);
      return {
        ingredientName: canonicalIngredientName(ingredient.ingredientName),
        measure: ingredient.measure,
        sortOrder: index + 1,
        amountValue: parsed?.value ?? null,
        amountMaxValue: parsed?.maxValue ?? null,
        amountUnit: parsed?.unit ?? null,
      };
    }),
    tags: recipe.tags.map((tagName) => ({ tagName })),
  };
  // Spec 0056 AC-5: the custom import always writes instructions, so they
  // are hashed; custom recipes have no IBA.
  return { ...fields, sourceHash: sourceHash(fields) };
}
