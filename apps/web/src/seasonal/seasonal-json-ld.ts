import {
  absoluteUrl,
  buildRecipeSlugPath,
  localizedPath,
  type Locale,
  type RecipeSearchResult,
} from "@bartendingapp/shared";

// Spec 0080 AC-10: a machine readable list of the recipe URLs on a seasonal
// collection page (schema.org ItemList), in the page's locale and order.
export function buildSeasonalItemListJsonLd({
  siteUrl,
  locale,
  name,
  pageUrl,
  recipes,
}: {
  siteUrl: string;
  locale: Locale;
  name: string;
  pageUrl: string;
  recipes: readonly RecipeSearchResult[];
}) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    url: pageUrl,
    numberOfItems: recipes.length,
    itemListElement: recipes.map((recipe, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: recipe.name,
      url: absoluteUrl(
        siteUrl,
        localizedPath(
          locale,
          `/recipes/${buildRecipeSlugPath(recipe.id, recipe.name, recipe.baseName)}`,
        ),
      ),
    })),
  };
}

// JSON for an inline <script type="application/ld+json">. Escapes "<" so a
// drink or collection name can never close the script tag early.
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
