import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { hreflangAlternates, localizedPath, type Locale } from "@bartendingapp/shared";
import { buildOpenGraph } from "@/lib/open-graph";
import { StarterBottlesPage } from "@/starter-bottles/starter-bottles-page";

// Spec 0095 AC-1: server rendered and indexable, rebuilt at most once a day.
// Must stay a literal (Next reads it statically). Nothing on this page may
// read cookies or headers, or the route turns dynamic.
export const revalidate = 86400;

interface BestStarterBottlesParams {
  locale: string;
}

// AC-7: localized title and description, canonical, hreflang, Open Graph.
export async function generateMetadata({
  params,
}: {
  params: Promise<BestStarterBottlesParams>;
}): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const t = await getTranslations({ locale, namespace: "starterBottles" });
  const title = t("metaTitle");
  const description = t("metaDescription");
  const canonicalPath = localizedPath(locale, "/best-starter-bottles");

  return {
    title,
    description,
    alternates: {
      canonical: canonicalPath,
      languages: hreflangAlternates(locale, (candidate) =>
        localizedPath(candidate, "/best-starter-bottles"),
      ),
    },
    openGraph: await buildOpenGraph(locale, { title, description, url: canonicalPath }),
  };
}

export default async function BestStarterBottlesRoute({
  params,
}: {
  params: Promise<BestStarterBottlesParams>;
}) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);

  return <StarterBottlesPage locale={locale} />;
}
