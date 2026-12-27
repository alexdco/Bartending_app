/**
 * A deterministic fixture catalog for the spec 0107 AC-10 regression test.
 * Test data only: never imported by app code.
 */
import type { StarterKitCatalog, StarterKitRecipe } from "./starterKit";

/** A tiny seeded PRNG (mulberry32), so the fixture never changes. */
const prng = (seed: number) => {
  let a = seed;
  return (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const INGREDIENT_COUNT = 40;
const RECIPE_COUNT = 160;
const TIERS = ["budget", "mid", "premium", null] as const;

export function regressionCatalog(): StarterKitCatalog {
  const rand = prng(106);
  const ingredientIds = Array.from(
    { length: INGREDIENT_COUNT },
    (_, i) => `i${String(i).padStart(2, "0")}`,
  );
  // Skewed popularity, so a few bottles dominate as in the real catalog.
  const pickIngredient = (): string =>
    ingredientIds[Math.floor(Math.pow(rand(), 2) * INGREDIENT_COUNT)]!;
  const recipes: readonly StarterKitRecipe[] = Array.from({ length: RECIPE_COUNT }, (_, i) => {
    const lineCount = 1 + Math.floor(rand() * 4);
    const ids = [...new Set(Array.from({ length: lineCount }, pickIngredient))];
    const fameRoll = rand();
    return {
      id: `r${String(i).padStart(3, "0")}`,
      name: `Recipe ${i}`,
      baseName: `Recipe ${i}`,
      fameScore: fameRoll < 0.2 ? null : Math.round(fameRoll * 100),
      ingredientIds: ids,
    };
  });
  const used = new Set(recipes.flatMap((recipe) => recipe.ingredientIds));
  const ingredients = ingredientIds
    .filter((id) => used.has(id))
    .map((id, index) => ({
      id,
      name: `Bottle ${id}`,
      baseName: `Bottle ${id}`,
      priceTier: TIERS[index % TIERS.length]!,
    }));
  return { recipes, ingredients };
}
