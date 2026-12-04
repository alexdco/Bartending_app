import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  formatSeasonalWindow,
  hreflangAlternates,
  localizedPath,
  type Locale,
} from "@bartendingapp/shared";
import { Link } from "@/i18n/navigation";
import { BackButton } from "@/components/back-button";
import { Card } from "@/components/card";
import { Text } from "@/components/text";
import { buildOpenGraph } from "@/lib/open-graph";
import { SITE_URL, siteAbsoluteUrl } from "@/lib/site-url";
import { getSeasonalCollections, getSeasonalFirstPage } from "@/seasonal/seasonal-data";
import { buildSeasonalItemListJsonLd, serializeJsonLd } from "@/seasonal/seasonal-json-ld";
import { SeasonalRecipeGrid, SeasonalRecipeGridMocktails } from "@/seasonal/seasonal-recipe-grid";

// Spec 0080 AC-10, AC-18: server rendered and indexable, rebuilt at most once
// an hour, so a collection switched off returns 404 within the hour. Must
// stay a literal (Next reads it statically). Nothing on this page may read
// cookies or headers, or the route turns dynamic.
export const revalidate = 3600;

// No slugs prebuilt at deploy: each page renders on its first request and is
// then cached, so a build never depends on the collections in the database.
export function generateStaticParams(): { slug: string }[] {
  return [];
}

interface SeasonalCollectionParams {
  locale: string;
  slug: string;
}

// Whether a page exists is decided by the index list (full catalog count),
// never by the recipes call, so mocktails mode cannot turn a page into a 404
// (spec 0080 API surface). Unknown, disabled, or thin slugs are not listed.
async function resolveCollection(slug: string, locale: Locale) {
  const collections = await getSeasonalCollections(locale);
  return {
    collection: collections.find((candidate) => candidate.slug === slug) ?? null,
    active: collections.find((candidate) => candidate.isActive) ?? null,
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<SeasonalCollectionParams>;
}): Promise<Metadata> {
  const { locale: rawLocale, slug } = await params;
  const locale = rawLocale as Locale;
  const { collection } = await resolveCollection(slug, locale);

  if (!collection) {
    return {};
  }

  const t = await getTranslations({ locale, namespace: "seasonal" });
  const title = t("collectionMetaTitle", { name: collection.name });
  const description = collection.description;
  const path = `/seasonal/${slug}`;
  const canonicalPath = localizedPath(locale, path);

  return {
    title,
    description,
    alternates: {
      canonical: canonicalPath,
      languages: hreflangAlternates(locale, (candidate) => localizedPath(candidate, path)),
    },
    openGraph: await buildOpenGraph(locale, { title, description, url: canonicalPath }),
  };
}

export default async function SeasonalCollectionPage({
  params,
}: {
  params: Promise<SeasonalCollectionParams>;
}) {
  const { locale: rawLocale, slug } = await params;
  const locale = rawLocale as Locale;
  setRequestLocale(locale);

  const { collection, active } = await resolveCollection(slug, locale);
  if (!collection) {
    notFound();
  }

  const t = await getTranslations("seasonal");
  const firstPage = await getSeasonalFirstPage(slug, locale);
  const range = formatSeasonalWindow(collection.windowStartsOn, collection.windowEndsOn, locale);
  const jsonLd = buildSeasonalItemListJsonLd({
    siteUrl: SITE_URL,
    locale,
    name: collection.name,
    pageUrl: siteAbsoluteUrl(localizedPath(locale, `/seasonal/${slug}`)),
    recipes: firstPage.recipes,
  });

  return (
    <main className="flex flex-1 flex-col gap-four p-six">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <BackButton fallbackHref="/seasonal" />

      {collection.isActive ? (
        <span className="self-start rounded-full bg-accent px-three py-one">
          <Text variant="label" className="text-accent-text">
            {t("inSeasonNow")}
          </Text>
        </span>
      ) : null}
      <Text variant="display" as="h1">
        {collection.name}
      </Text>
      <Text variant="body" muted>
        {collection.description}
      </Text>

      {/* AC-10: off season, say when it is in season and point to the
          collection that is (by the server's UTC date). */}
      {collection.isActive ? null : (
        <Card className="flex flex-col gap-one">
          {range ? <Text variant="label">{t("inSeasonRange", { range })}</Text> : null}
          {active ? (
            <Link href={`/seasonal/${active.slug}`} className="underline">
              <Text variant="body" as="span">
                {t("activeLink", { name: active.name })}
              </Text>
            </Link>
          ) : null}
        </Card>
      )}

      {/* Spec 0080 AC-14 (spec 0063 AC-14 pattern): the full catalog grid is
          hidden by CSS before paint in mocktails only mode and under the
          adult toggle; the client grid refetched with the mode flag shows
          instead. */}
      <SeasonalRecipeGridMocktails slug={slug} />
      <div data-mocktails="hide" data-drink-list="full">
        <SeasonalRecipeGrid slug={slug} initialPage={firstPage} />
      </div>
    </main>
  );
}
