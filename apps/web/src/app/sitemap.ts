import type { MetadataRoute } from "next";
import {
  buildLearnArticleSlugPath,
  buildRecipeSlugPath,
  fetchLiveCreatorPages,
  fetchSeasonalCollections,
  LEARN_CATEGORIES,
  listAllRecipesForSitemap,
  listPopularRegions,
  listPublishedLearnArticlesForSitemap,
  LAUNCHED_LOCALES,
  localizedPath,
  LOCALE_HREFLANG,
  slugify,
  type Locale,
} from "@bartendingapp/shared";
import { supabasePublic } from "@/lib/supabase-public";
import { siteAbsoluteUrl } from "@/lib/site-url";

// Spec 0110 AC-14: rebuilt at most hourly, so a hidden creator page leaves
// within an hour (a stale entry just returns 404).
export const revalidate = 3600;

/**
 * One entry per launched locale for a page, each listing every launched
 * locale's URL as an hreflang alternate. `pathFor` gives the unprefixed path in that locale,
 * since a recipe's slug differs by language.
 */
function localizedEntries(
  pathFor: (locale: Locale) => string,
  lastModified?: string,
): MetadataRoute.Sitemap {
  const urlFor = (locale: Locale) => siteAbsoluteUrl(localizedPath(locale, pathFor(locale)));
  const languages = Object.fromEntries(
    LAUNCHED_LOCALES.map((locale) => [LOCALE_HREFLANG[locale], urlFor(locale)]),
  );

  return LAUNCHED_LOCALES.map((locale) => ({
    url: urlFor(locale),
    ...(lastModified ? { lastModified } : {}),
    alternates: { languages },
  }));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [recipes, regions, articles, seasonalCollections, creators] = await Promise.all([
    listAllRecipesForSitemap(supabasePublic),
    listPopularRegions(supabasePublic),
    listPublishedLearnArticlesForSitemap(supabasePublic),
    // Spec 0080 AC-11, AC-18: only enabled collections with 8 or more drinks.
    fetchSeasonalCollections(supabasePublic),
    // Spec 0110 AC-14: every page live for a guest.
    fetchLiveCreatorPages(supabasePublic),
  ]);

  const homeEntries = localizedEntries(() => "/");

  const recipeEntries = recipes.flatMap((recipe) =>
    localizedEntries(
      (locale) =>
        `/recipes/${buildRecipeSlugPath(
          recipe.id,
          recipe.namesByLocale[locale],
          recipe.namesByLocale.en,
        )}`,
    ),
  );

  const regionEntries = regions.flatMap((region) =>
    localizedEntries(() => `/popular/${slugify(region, "region")}`),
  );

  const learnEntries = [
    ...localizedEntries(() => "/learn"),
    ...LEARN_CATEGORIES.flatMap((category) => localizedEntries(() => `/learn/${category}`)),
    ...articles.flatMap((article) =>
      localizedEntries(
        () => `/learn/${article.category}/${buildLearnArticleSlugPath(article.id, article.title)}`,
        article.updatedAt,
      ),
    ),
  ];

  const seasonalEntries = [
    ...localizedEntries(() => "/seasonal"),
    ...seasonalCollections.flatMap((collection) =>
      localizedEntries(() => `/seasonal/${collection.slug}`),
    ),
  ];

  // Spec 0095 AC-8: the public best starter bottles page, no lastModified.
  const starterBottlesEntries = localizedEntries(() => "/best-starter-bottles");

  // A failed read throws like the other reads, so revalidation keeps the
  // last good sitemap instead of dropping every creator page.
  if (!creators.ok) {
    throw new Error(`Creator pages sitemap read failed: ${creators.error}`);
  }
  const creatorEntries = creators.value.flatMap((creator) =>
    localizedEntries(() => `/creators/${creator.publicId}`, creator.lastModified ?? undefined),
  );

  return [
    ...homeEntries,
    ...recipeEntries,
    ...regionEntries,
    ...learnEntries,
    ...seasonalEntries,
    ...starterBottlesEntries,
    ...creatorEntries,
  ];
}
