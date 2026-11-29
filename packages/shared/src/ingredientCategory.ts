/**
 * The one TypeScript source for ingredient categories and the alcohol rule
 * (spec 0066 AC-2). The SQL twin is `public.is_alcoholic_category(text)`;
 * `supabase/tests/alcoholic_category_check.sql` pins the same truth table as
 * `ingredientCategory.test.ts`, so change both together.
 */

export const INGREDIENT_CATEGORIES = ["spirit", "liqueur", "wine_beer", "citrus", "other"] as const;

export type IngredientCategory = (typeof INGREDIENT_CATEGORIES)[number];

export const ALCOHOLIC_INGREDIENT_CATEGORIES: ReadonlySet<IngredientCategory> = new Set([
  "spirit",
  "liqueur",
  "wine_beer",
]);

const NON_ALCOHOLIC_CATEGORIES: ReadonlySet<string> = new Set<IngredientCategory>([
  "citrus",
  "other",
]);

/**
 * Whether an ingredient with this category counts as alcohol. Fails closed:
 * null (not classified yet) and any unknown string count as alcoholic; only
 * `citrus` and `other` do not. Takes `string` because some payloads (the bar
 * snapshot's substitutes) type the category loosely.
 */
export function isAlcoholicCategory(category: string | null): boolean {
  return category === null || !NON_ALCOHOLIC_CATEGORIES.has(category);
}

export function isIngredientCategory(value: string): value is IngredientCategory {
  return (INGREDIENT_CATEGORIES as readonly string[]).includes(value);
}

/**
 * Whether a string is already in `ingredients.normalized_name` form,
 * `lower(btrim(regexp_replace(name, '\s+', ' ', 'g')))`: lowercase, no
 * leading or trailing space, and only single plain spaces inside. Used by the
 * `ingredientCategories` override keys (spec 0066 AC-8).
 */
export function isNormalizedNameKey(key: string): boolean {
  return (
    key.length > 0 &&
    key === key.toLowerCase() &&
    key === key.trim() &&
    !/\s{2,}/.test(key) &&
    !/[^\S ]/.test(key)
  );
}
