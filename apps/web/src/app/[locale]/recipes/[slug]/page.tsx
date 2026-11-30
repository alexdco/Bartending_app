import type { Metadata } from "next";
import { cache } from "react";
import {
  buildOpenGraph,
  OG_CARD_SIZE,
  recipeCardImagePath,
  recipeCardName,
} from "@/lib/open-graph";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import {
  buildRecipeShareUrl,
  buildRecipeSlugPath,
  extractIdFromRecipeSlug,
  fetchRecipeDetail,
  fetchRecipeRedirect,
  fetchRecipesByIds,
  isLaunchedLocale,
  LAUNCHED_LOCALES,
  localizedPath,
  LOCALE_HREFLANG,
  type Locale,
} from "@bartendingapp/shared";
import { BackButton } from "@/components/back-button";
import { Text } from "@/components/text";
import { supabasePublic } from "@/lib/supabase-public";
import { SITE_URL } from "@/lib/site-url";
import { permanentRedirect } from "@/i18n/navigation";
import { CommentSection } from "@/comments/comment-section";
import { FlavorProfileSection } from "@/recipes/flavor-profile-section";
import { RecipeDetailHeader } from "@/recipes/recipe-detail-header";
import { RecipeMeasures } from "@/recipes/recipe-measures";
import { RecipeNotesSections } from "@/recipes/recipe-notes-sections";
import { AllergenSection } from "@/recipes/allergen-section";
import { buildRecipeJsonLd } from "@/recipes/recipe-json-ld";
import { RecommendationsSection } from "@/recipe-recommendations/recommendations-section";
import { MocktailsUnavailable } from "@/mocktails/mocktails-unavailable";

interface RecipePageParams {
  slug: string;
}

/**
 * One detail fetch per recipe and locale per request: `generateMetadata` and
 * the page share it. The Supabase RPC is a POST, which Next doesn't memoize.
 */
const getRecipeDetail = cache((id: string, locale: Locale) =>
  fetchRecipeDetail(supabasePublic, id, locale),
);

/**
 * The live recipe for this slug. A hidden duplicate permanently redirects
 * (308) to its kept recipe in the same locale, one hop only; anything else
 * missing is a 404 (spec 0036, AC-2, AC-3).
 */
async function resolveRecipe(slugParam: string, locale: Locale) {
  const id = extractIdFromRecipeSlug(slugParam);
  if (!id) {
    notFound();
  }

  const recipe = await getRecipeDetail(id, locale);
  if (recipe) {
    return recipe;
  }

  const redirectLookup = await fetchRecipeRedirect(supabasePublic, id);
  if (redirectLookup.error) {
    throw new Error(`Recipe redirect lookup failed: ${redirectLookup.error.message}`);
  }

  const target = redirectLookup.data ? await getRecipeDetail(redirectLookup.data, locale) : null;
  if (!target) {
    notFound();
  }

  // Throws like Next's own permanentRedirect, but next-intl doesn't type it as never.
  return permanentRedirect({
    href: `/recipes/${buildRecipeSlugPath(target.id, target.name, target.baseName)}`,
    locale,
  }) as never;
}

/** The slug in another locale, from the light name lookup rather than a full detail fetch. */
async function resolveSlugForLocale(id: string, locale: Locale): Promise<string | null> {
  const [recipe] = await fetchRecipesByIds(supabasePublic, [id], locale);
  return recipe ? buildRecipeSlugPath(recipe.id, recipe.name, recipe.baseName) : null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<RecipePageParams>;
}): Promise<Metadata> {
  const { slug } = await params;
  const locale = (await getLocale()) as Locale;
  const recipe = await resolveRecipe(slug, locale);

  const canonicalSlugPath = buildRecipeSlugPath(recipe.id, recipe.name, recipe.baseName);
  const canonicalPath = localizedPath(locale, `/recipes/${canonicalSlugPath}`);
  const ingredientNames = recipe.ingredients.map((ingredient) => ingredient.name).join(", ");
  const t = await getTranslations("recipe");
  const description = t("metaDescription", { name: recipe.name, ingredients: ingredientNames });

  const isLaunched = isLaunchedLocale(locale);
  const otherLocales = isLaunched
    ? LAUNCHED_LOCALES.filter((candidate) => candidate !== locale)
    : [];
  const otherSlugs = await Promise.all(
    otherLocales.map((candidate) => resolveSlugForLocale(recipe.id, candidate)),
  );

  const languages: Record<string, string> = isLaunched
    ? { [LOCALE_HREFLANG[locale]]: canonicalPath }
    : {};
  otherLocales.forEach((candidate, index) => {
    const otherSlug = otherSlugs[index];
    if (otherSlug) {
      languages[LOCALE_HREFLANG[candidate]] = localizedPath(candidate, `/recipes/${otherSlug}`);
    }
  });

  return {
    title: recipe.name,
    description,
    alternates: {
      canonical: canonicalPath,
      languages,
    },
    openGraph: await buildOpenGraph(locale, {
      title: recipe.name,
      description,
      url: canonicalPath,
      // Spec 0071 AC-8: the generated recipe card, never the raw photo.
      images: [
        {
          url: recipeCardImagePath(locale, canonicalSlugPath),
          ...OG_CARD_SIZE,
          alt: recipeCardName(recipe, locale),
        },
      ],
    }),
  };
}

export default async function RecipeDetailPage({ params }: { params: Promise<RecipePageParams> }) {
  const { slug } = await params;
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("recipe");
  const recipe = await resolveRecipe(slug, locale);

  const canonicalSlugPath = buildRecipeSlugPath(recipe.id, recipe.name, recipe.baseName);
  if (slug !== canonicalSlugPath) {
    permanentRedirect({ href: `/recipes/${canonicalSlugPath}`, locale });
  }

  const shareUrl = buildRecipeShareUrl(SITE_URL, locale, recipe);
  const jsonLd = buildRecipeJsonLd(recipe, shareUrl);

  return (
    <main className="flex flex-col gap-four p-six print:p-0">
      {jsonLd ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      ) : null}

      {/* Spec 0063 AC-6, AC-14: a recipe that is not mocktail safe is hidden
          by CSS before paint in mocktails only mode, and the notice shows. */}
      {recipe.mocktailSafe ? null : (
        <div className="contents print:hidden">
          <MocktailsUnavailable />
        </div>
      )}
      <div
        className="flex flex-col gap-four"
        data-mocktails={recipe.mocktailSafe ? undefined : "hide"}
      >
        {/* Spec 0071 AC-7: each `contents print:hidden` wrapper is layout
            neutral on screen and drops its section from the printed card. */}
        <div className="contents print:hidden">
          <BackButton fallbackHref="/search" />
        </div>
        <RecipeDetailHeader recipe={recipe} shareUrl={shareUrl} />

        <div className="contents print:hidden">
          <FlavorProfileSection heading={t("flavorProfile")} flavors={recipe.flavorProfile} />
        </div>

        <RecipeMeasures
          key={recipe.id}
          recipeId={recipe.id}
          method={recipe.method}
          ingredients={recipe.ingredients}
          ingredientsHeading={t("ingredients")}
          instructions={
            <section className="flex flex-col gap-two">
              <Text variant="heading" as="h2">
                {t("instructions")}
              </Text>
              <Text variant="body" className="whitespace-pre-line">
                {recipe.instructions}
              </Text>
            </section>
          }
        />

        <RecipeNotesSections recipe={recipe} />

        <AllergenSection ingredients={recipe.ingredients} />

        <div className="contents print:hidden">
          <RecommendationsSection
            recipeId={recipe.id}
            recipeName={recipe.name}
            recipeBaseName={recipe.baseName}
          />

          <CommentSection recipeId={recipe.id} />
        </div>
      </div>
    </main>
  );
}
