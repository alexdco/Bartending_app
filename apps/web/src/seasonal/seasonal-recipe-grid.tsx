"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import {
  fetchSeasonalCollectionRecipes,
  type Locale,
  type SeasonalCollectionPage,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { LinkButton } from "@/components/link-button";
import { Spinner } from "@/components/spinner";
import { supabase } from "@/lib/supabase";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";
import { RecipeCard } from "@/recipes/recipe-card";

export function seasonalRecipesQueryKey(slug: string, locale: Locale, mocktailsOnly: boolean) {
  return ["seasonal", "recipes", slug, locale, { mocktailsOnly }] as const;
}

// A server rendered page is at most an hour old (revalidate = 3600), so its
// first page is treated as fresh for that long instead of refetched on mount.
const SERVER_PAGE_STALE_MS = 60 * 60 * 1000;

// Spec 0080 AC-10, AC-14: a collection's drinks by fame_score, 48 at a time
// with "Show more". With initialPage (the full catalog grid) the first page
// comes from the server render, so the cards are in the HTML for crawlers.
// Without it (the mocktails grid) every page is fetched here. A collection
// with no drinks in the mode shows the empty state.
function SeasonalRecipePager({
  slug,
  mocktailsOnly,
  initialPage,
}: {
  slug: string;
  mocktailsOnly: boolean;
  initialPage?: SeasonalCollectionPage;
}) {
  const t = useTranslations("seasonal");
  const tSearch = useTranslations("search");
  const locale = useLocale() as Locale;

  const query = useInfiniteQuery({
    queryKey: seasonalRecipesQueryKey(slug, locale, mocktailsOnly),
    queryFn: ({ pageParam }) =>
      fetchSeasonalCollectionRecipes(supabase, {
        slug,
        locale,
        mocktailsOnly,
        offset: pageParam,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.recipes.length, 0);
      return lastPage.recipes.length > 0 && loaded < lastPage.totalCount ? loaded : undefined;
    },
    ...(initialPage
      ? {
          initialData: { pages: [initialPage], pageParams: [0] },
          staleTime: SERVER_PAGE_STALE_MS,
        }
      : {}),
  });

  if (query.isPending) {
    return (
      <div className="flex justify-center py-six">
        <Spinner label={tSearch("loading")} />
      </div>
    );
  }

  if (query.isError) {
    return (
      <EmptyState
        title={tSearch("errorTitle")}
        description={tSearch("errorDescription")}
        action={<LinkButton href="/seasonal">{t("browseAll")}</LinkButton>}
      />
    );
  }

  const recipes = query.data.pages.flatMap((page) => page.recipes);

  if (recipes.length === 0) {
    return (
      <EmptyState
        title={t("emptyTitle")}
        description={t("emptyDescription")}
        action={<LinkButton href="/seasonal">{t("browseAll")}</LinkButton>}
      />
    );
  }

  return (
    <div className="flex flex-col gap-four">
      <div className="grid grid-cols-2 gap-three sm:grid-cols-3 md:grid-cols-4">
        {recipes.map((recipe) => (
          <RecipeCard key={recipe.id} recipe={recipe} />
        ))}
      </div>
      {query.hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="secondary"
            onClick={() => void query.fetchNextPage()}
            disabled={query.isFetchingNextPage}
          >
            {query.isFetchingNextPage ? tSearch("loading") : t("showMore")}
          </Button>
        </div>
      )}
    </div>
  );
}

// The full catalog grid. The page wraps it in data-mocktails="hide", so CSS
// hides it before paint in mocktails only mode and under the adult toggle.
export function SeasonalRecipeGrid({
  slug,
  initialPage,
}: {
  slug: string;
  initialPage: SeasonalCollectionPage;
}) {
  return <SeasonalRecipePager slug={slug} mocktailsOnly={false} initialPage={initialPage} />;
}

// Spec 0080 AC-14 (the popular by region pattern, spec 0063 AC-14): in
// mocktails only mode, or with the adult toggle on, this grid takes the
// hidden server grid's place, refetched with the mode flag. Renders and
// fetches nothing for everyone else, and nothing until the mode is known.
export function SeasonalRecipeGridMocktails({ slug }: { slug: string }) {
  const { mocktailsOnly, ready } = useMocktailsQuery();
  return ready && mocktailsOnly ? <SeasonalRecipePager slug={slug} mocktailsOnly /> : null;
}
