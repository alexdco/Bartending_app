import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  formatSeasonalWindow,
  hreflangAlternates,
  localizedPath,
  type Locale,
} from "@bartendingapp/shared";
import { BackButton } from "@/components/back-button";
import { Card } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { Text } from "@/components/text";
import { buildOpenGraph } from "@/lib/open-graph";
import { getSeasonalCollections } from "@/seasonal/seasonal-data";
import { SeasonalCollectionLink } from "@/seasonal/seasonal-collection-link";

// Spec 0080 AC-9, AC-18: server rendered and indexable, rebuilt at most once
// an hour, so switching a collection off shows here within the hour. Must
// stay a literal (Next reads it statically). Nothing on this page may read
// cookies or headers, or the route turns dynamic.
export const revalidate = 3600;

interface SeasonalIndexParams {
  locale: string;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<SeasonalIndexParams>;
}): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const t = await getTranslations({ locale, namespace: "seasonal" });
  const title = t("indexMetaTitle");
  const description = t("indexMetaDescription");
  const canonicalPath = localizedPath(locale, "/seasonal");

  return {
    title,
    description,
    alternates: {
      canonical: canonicalPath,
      languages: hreflangAlternates(locale, (candidate) => localizedPath(candidate, "/seasonal")),
    },
    openGraph: await buildOpenGraph(locale, { title, description, url: canonicalPath }),
  };
}

// AC-9, AC-14: every enabled collection with at least 8 drinks in the full
// catalog (the server cannot know the mode), the active one marked "In
// season now", the rest with their next (or current) window.
export default async function SeasonalIndexPage({
  params,
}: {
  params: Promise<SeasonalIndexParams>;
}) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);

  const t = await getTranslations("seasonal");
  const collections = await getSeasonalCollections(locale);

  return (
    <main className="flex flex-1 flex-col gap-four p-six">
      <BackButton fallbackHref="/" />
      <Text variant="display" as="h1">
        {t("indexTitle")}
      </Text>
      <Text variant="body" muted>
        {t("indexIntro")}
      </Text>

      {collections.length === 0 ? (
        <EmptyState title={t("indexEmptyTitle")} description={t("indexEmptyDescription")} />
      ) : (
        <ul className="flex flex-col gap-three">
          {collections.map((collection) => {
            const range = formatSeasonalWindow(
              collection.windowStartsOn,
              collection.windowEndsOn,
              locale,
            );
            return (
              <li key={collection.slug}>
                <SeasonalCollectionLink slug={collection.slug}>
                  <Card
                    className={`flex flex-col gap-one ${collection.isActive ? "border-accent" : ""}`}
                  >
                    {collection.isActive ? (
                      <span className="self-start rounded-full bg-accent px-three py-one">
                        <Text variant="label" className="text-accent-text">
                          {t("inSeasonNow")}
                        </Text>
                      </span>
                    ) : range ? (
                      <Text variant="label" muted>
                        {t("inSeasonRange", { range })}
                      </Text>
                    ) : null}
                    <Text variant="subheading" as="h2">
                      {collection.name}
                    </Text>
                    <Text variant="body" muted>
                      {collection.description}
                    </Text>
                    <Text variant="bodySmall" muted>
                      {t("drinkCount", { count: collection.drinkCount })}
                    </Text>
                  </Card>
                </SeasonalCollectionLink>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
