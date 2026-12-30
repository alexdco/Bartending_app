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
import { RecipeJournalPanel } from "@/recipe-journal/recipe-journal-panel";
import { FlavorProfileSection } from "@/recipes/flavor-profile-section";
import { RecipeDetailHeader } from "@/recipes/recipe-detail-header";
import { RecipeMeasures } from "@/recipes/recipe-measures";
import { RecipeNotesSections } from "@/recipes/recipe-notes-sections";
import { AllergenSection } from "@/recipes/allergen-section";
import { FoodPairingsSection } from "@/recipes/food-pairings-section";
import { buildRecipeJsonLd } from "@/recipes/recipe-json-ld";
import { RecommendationsSection } from "@/recipe-recommendations/recommendations-section";
import { SimilarRecipesSection } from "@/recipe-recommendations/similar-recipes-section";
import { MocktailsUnavailable } from "@/mocktails/mocktails-unavailable";
import { MocktailProvider } from "@/recipes/mocktail-provider";
import { isMocktailQuery, MOCKTAIL_QUERY } from "@/recipes/mocktail-query";
import { RecipeVersionProvider } from "@/recipe-versions/recipe-version-context";
import { getGlossary } from "@/glossary/get-glossary";
import { GlossaryText } from "@/glossary/glossary-text";
import { parseVersionQuery, VERSION_QUERY } from "@/recipe-versions/version-query";
import { SeedRecipeDetail } from "@/offline/seed-recipe-detail";

interface RecipePageParams {
  slug: string;
}

interface RecipePageSearchParams {
  mocktail?: string | string[];
  /** Spec 0083 AC-6: the selected recipe version, applied on the client. */
  version?: string | string[];
}

/** The query a redirect keeps: only `mocktail=1` and `version` (spec 0076 AC-2, spec 0083 AC-6). */
interface KeptQuery {
  readonly mocktail: boolean;
  readonly version: string | null;
}

function keptQuery(searchParams: RecipePageSearchParams): KeptQuery {
  return {
    mocktail: isMocktailQuery(searchParams.mocktail),
    version: parseVersionQuery(searchParams.version),
  };
}

/**
 * A recipe redirect target, carrying only `mocktail=1` (spec 0076 AC-2) and
 * `version` (spec 0083 AC-6), dropping any other query.
 */
function recipeHref(slugPath: string, kept: KeptQuery) {
  const pathname = `/recipes/${slugPath}`;
  const query = {
    ...(kept.mocktail ? MOCKTAIL_QUERY : {}),
    ...(kept.version ? { [VERSION_QUERY]: kept.version } : {}),
  };
  return Object.keys(query).length > 0 ? { pathname, query } : pathname;
}

const NO_KEPT_QUERY: KeptQuery = { mocktail: false, version: null };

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
async function resolveRecipe(slugParam: string, locale: Locale, kept: KeptQuery = NO_KEPT_QUERY) {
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
    href: recipeHref(buildRecipeSlugPath(target.id, target.name, target.baseName), kept),
    locale,
  }) as never;
}

/** The slug in another locale, from the light name lookup rather than a full detail fetch. */
async function resolveSlugForLocale(id: string, locale: Locale): Promise<string | null> {
  const [recipe] = await fetchRecipesByIds(supabasePublic, [id], locale);
  return recipe ? buildRecipeSlugPath(recipe.id, recipe.name, recipe.baseName) : null;
}

// Spec 0076 AC-12: `?mocktail=1` changes nothing here. Title, description,
// Open Graph, and the canonical URL stay the plain recipe's; the query is
// read only so a redirect from here keeps it.
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<RecipePageParams>;
  searchParams: Promise<RecipePageSearchParams>;
}): Promise<Metadata> {
  const { slug } = await params;
  const locale = (await getLocale()) as Locale;
  const recipe = await resolveRecipe(slug, locale, keptQuery(await searchParams));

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

export default async function RecipeDetailPage({
  params,
  searchParams,
}: {
  params: Promise<RecipePageParams>;
  searchParams: Promise<RecipePageSearchParams>;
}) {
  const { slug } = await params;
  const kept = keptQuery(await searchParams);
  const mocktail = kept.mocktail;
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("recipe");
  // Spec 0084 AC-8: the glossary read starts with the recipe read. Most
  // instructions are in the page locale; an English fallback reads en after.
  const [recipe] = await Promise.all([resolveRecipe(slug, locale, kept), getGlossary(locale)]);
  const glossaryTerms = await getGlossary(recipe.instructionsLocale);

  const canonicalSlugPath = buildRecipeSlugPath(recipe.id, recipe.name, recipe.baseName);
  if (slug !== canonicalSlugPath) {
    permanentRedirect({ href: recipeHref(canonicalSlugPath, kept), locale });
  }

  const shareUrl = buildRecipeShareUrl(SITE_URL, locale, recipe);
  const jsonLd = buildRecipeJsonLd(
    recipe,
    shareUrl,
    recipe.basedOn ? buildRecipeShareUrl(SITE_URL, locale, recipe.basedOn) : null,
  );

  return (
    <main className="flex flex-col gap-four p-six print:p-0">
      {/* Spec 0086 AC-11: saved for offline from this render, no extra request. */}
      <SeedRecipeDetail recipe={recipe} locale={locale} />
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
        {/* Spec 0076: "Make it a mocktail" state for the share action, the
            measures, and the allergen section, reset per recipe. */}
        <MocktailProvider
          key={recipe.id}
          recipeId={recipe.id}
          mocktailSafe={recipe.mocktailSafe}
          ingredients={recipe.ingredients}
          initialMocktail={mocktail}
        >
          {/* Spec 0083: the user's versions load on the client only, never in this HTML. */}
          <RecipeVersionProvider
            recipeId={recipe.id}
            ingredients={recipe.ingredients}
            initialVersionId={kept.version}
          >
            <RecipeDetailHeader recipe={recipe} shareUrl={shareUrl} />

            <div className="contents print:hidden">
              <FlavorProfileSection heading={t("flavorProfile")} flavors={recipe.flavorProfile} />
            </div>

            <RecipeMeasures
              key={recipe.id}
              recipeId={recipe.id}
              recipeName={recipe.name}
              slugPath={canonicalSlugPath}
              method={recipe.method}
              ingredients={recipe.ingredients}
              ingredientsHeading={t("ingredients")}
              alcoholFree={recipe.alcoholicStatus === "non_alcoholic"}
              guidedRecipe={{
                id: recipe.id,
                name: recipe.name,
                instructions: recipe.instructions,
                method: recipe.method,
                straining: recipe.straining,
                glass: recipe.glass,
                ingredients: recipe.ingredients,
              }}
              instructions={
                <section className="flex flex-col gap-two">
                  <Text variant="heading" as="h2">
                    {t("instructions")}
                  </Text>
                  <Text variant="body" className="whitespace-pre-line">
                    <GlossaryText
                      text={recipe.instructions}
                      terms={glossaryTerms}
                      locale={recipe.instructionsLocale}
                      surface="recipe"
                    />
                  </Text>
                </section>
              }
            />

            {/* Spec 0079: private notes and made it log, client only, never printed. */}
            <RecipeJournalPanel recipeId={recipe.id} drinkName={recipe.name} />

            <RecipeNotesSections recipe={recipe} />

            {/* Spec 0085: after the Presentation tip, before allergens, printed. */}
            <FoodPairingsSection recipe={recipe} />

            <AllergenSection ingredients={recipe.ingredients} />
          </RecipeVersionProvider>
        </MocktailProvider>

        <div className="contents print:hidden">
          {/* Spec 0081 AC-17: similar drinks, directly above "You may also like". */}
          <SimilarRecipesSection recipeId={recipe.id} />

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
