import { cache } from "react";
import type { Metadata } from "next";
import { buildOpenGraph } from "@/lib/open-graph";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import {
  buildLearnArticleSlugPath,
  extractIdFromRecipeSlug,
  fetchArticleDetail,
  GLOSSARY_LEARN_LOCALE,
  hreflangAlternates,
  isLearnCategory,
  localizedPath,
  withoutGlossaryArticle,
} from "@bartendingapp/shared";
import { getGlossary } from "@/glossary/get-glossary";
import { permanentRedirect } from "@/i18n/navigation";
import type { Locale } from "@bartendingapp/shared";
import { BackButton } from "@/components/back-button";
import { Text } from "@/components/text";
import { supabasePublic } from "@/lib/supabase-public";
import { LearnArticleBody } from "@/learn/learn-article-body";

// Spec 0053: built on first visit, then served from cache and rebuilt at most
// every 60 seconds. Must stay a literal (Next reads it statically). Nothing on
// this page may read cookies or headers, or the route turns dynamic again.
export const revalidate = 60;

// No article is prebuilt at deploy; each is built on its first visit (spec 0053).
export function generateStaticParams(): { category: string; slug: string }[] {
  return [];
}

interface LearnArticleParams {
  locale: string;
  category: string;
  slug: string;
}

// One read per render, shared by generateMetadata and the page body (spec 0053 AC-6).
// Found by id alone, so the row's real category wins over the URL's (spec 0069 AC-7).
const resolveArticle = cache(async (slugParam: string) => {
  const id = extractIdFromRecipeSlug(slugParam);
  if (!id) {
    return null;
  }

  return fetchArticleDetail(supabasePublic, id);
});

export async function generateMetadata({
  params,
}: {
  params: Promise<LearnArticleParams>;
}): Promise<Metadata> {
  const { locale: localeParam, category, slug } = await params;
  const locale = localeParam as Locale;
  const article = isLearnCategory(category) ? await resolveArticle(slug) : null;

  if (!article) {
    return {};
  }

  const articlePath = `/learn/${article.category}/${buildLearnArticleSlugPath(article.id, article.title)}`;
  const canonicalPath = localizedPath(locale, articlePath);

  // Spec 0033 AC-6: the article's own summary, never the site description.
  // Bodies are English only, so /es and /pt show the English summary too.
  return {
    title: article.title,
    description: article.summary,
    alternates: {
      canonical: canonicalPath,
      languages: hreflangAlternates(locale, (candidate) => localizedPath(candidate, articlePath)),
    },
    openGraph: await buildOpenGraph(locale, {
      title: article.title,
      description: article.summary,
      url: canonicalPath,
    }),
  };
}

export default async function LearnArticlePage({
  params,
}: {
  params: Promise<LearnArticleParams>;
}) {
  const { locale: localeParam, category, slug } = await params;
  const locale = localeParam as Locale;
  setRequestLocale(locale);

  if (!isLearnCategory(category)) {
    notFound();
  }

  // The glossary read runs beside the article read, inside this page's 60
  // second revalidation (spec 0084 AC-8). A failed read gives no terms.
  const [article, glossary] = await Promise.all([
    resolveArticle(slug),
    getGlossary(GLOSSARY_LEARN_LOCALE),
  ]);

  if (!article) {
    notFound();
  }

  // One combined redirect when the category or the slug isn't the canonical
  // one, so an old category link keeps working (spec 0069 AC-7).
  const canonicalSlugPath = buildLearnArticleSlugPath(article.id, article.title);
  if (category !== article.category || slug !== canonicalSlugPath) {
    permanentRedirect({ href: `/learn/${article.category}/${canonicalSlugPath}`, locale });
  }

  return (
    <article className="flex flex-1 flex-col gap-four p-six">
      <BackButton fallbackHref={`/learn/${article.category}`} />
      <Text variant="display" as="h1">
        {article.title}
      </Text>
      <LearnArticleBody
        markdown={article.bodyMarkdown}
        glossary={withoutGlossaryArticle(glossary, article.id)}
      />
    </article>
  );
}
