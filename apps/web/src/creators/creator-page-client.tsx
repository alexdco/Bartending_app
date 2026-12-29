"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import {
  appendCreatorRecipes,
  buildCreatorPageViewedEvent,
  RATING_AVERAGE_FORMAT,
  type CreatorPage,
  type CreatorRecipe,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Link } from "@/i18n/navigation";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";
import { StarRating } from "@/ratings/star-rating";
import { RecipeCard } from "@/recipes/recipe-card";
import { CreatorShareAction } from "./creator-share-action";
import { useCreatorPage, useCreatorRecipes } from "./use-creator-page";

// Spec 0110 AC-1, AC-2, AC-10, AC-18: a creator's page. The server already
// decided page versus 404 with the viewer's session and passes its rows,
// unfiltered, as initial data. The name, date, and owner banner always come
// from that unfiltered row; the stats and the list follow mocktails mode.
// When the server's load failed, the client loads it itself and shows the
// error state with Retry, never the not found page.

export interface CreatorPageClientProps {
  publicId: string;
  /** Undefined when the server load failed (AC-18). */
  initialPage: CreatorPage | undefined;
  initialRecipes: readonly CreatorRecipe[] | undefined;
  /** The absolute share URL, built on the server so Share awaits nothing (AC-15). */
  shareUrl: string;
}

export function CreatorPageClient({
  publicId,
  initialPage,
  initialRecipes,
  shareUrl,
}: CreatorPageClientProps) {
  const t = useTranslations("creators");
  const tCommon = useTranslations("common");
  const page = useCreatorPage(publicId, { initialPage });
  useTrackPageViewed(page.data);

  if (page.data === null) {
    // Not found after the first load (hidden or blocked since): the same
    // message as the site's 404 page.
    return (
      <div className="flex flex-col gap-four p-six">
        <BackButton />
        <EmptyState
          title={tCommon("notFoundTitle")}
          description={tCommon("notFoundBody")}
          action={
            <Link href="/" className="underline hover:text-text">
              {tCommon("goHome")}
            </Link>
          }
        />
      </div>
    );
  }

  if (!page.data) {
    return (
      <div className="flex flex-col gap-six p-six">
        <BackButton />
        {page.isError ? (
          <EmptyState
            title={t("loadError")}
            action={<Button onClick={() => page.refetch()}>{tCommon("retry")}</Button>}
          />
        ) : (
          <div className="flex justify-center py-six">
            <Spinner label={tCommon("loading")} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-six p-six">
      <div className="flex items-start justify-between gap-three">
        <BackButton />
        {/* AC-15: only a page others can open is worth sharing. */}
        {!(page.data.isOwner && page.data.ownerStatus !== "live") && (
          <CreatorShareAction shareUrl={shareUrl} title={page.data.displayName ?? ""} />
        )}
      </div>
      <OwnerPreviewBanner page={page.data} />
      <CreatorIdentity page={page.data} />
      <MocktailsAware
        unfiltered={<CreatorStats page={page.data} />}
        filtered={<FilteredStats publicId={publicId} />}
      />
      <section aria-labelledby="creator-recipes" className="flex flex-col gap-three">
        <Text variant="heading" as="h2" id="creator-recipes">
          {t("recipesHeading")}
        </Text>
        <MocktailsAware
          unfiltered={
            <CreatorRecipes
              publicId={publicId}
              mocktailsOnly={false}
              initialRecipes={initialRecipes}
              emptyText={null}
            />
          }
          filtered={
            <CreatorRecipes
              publicId={publicId}
              mocktailsOnly
              initialRecipes={undefined}
              emptyText={
                page.data.displayName ? t("noMocktails", { name: page.data.displayName }) : null
              }
            />
          }
        />
      </section>
    </div>
  );
}

/** AC-17: once per successful page load, not on a refetch or a mode switch. */
function useTrackPageViewed(page: CreatorPage | null | undefined) {
  const tracked = useRef<string | null>(null);
  useEffect(() => {
    if (!page || tracked.current === page.publicId) return;
    tracked.current = page.publicId;
    const event = buildCreatorPageViewedEvent({
      public_id: page.publicId,
      is_owner: page.isOwner,
      recipe_count: page.recipeCount,
    });
    track(event.name, event.properties);
  }, [page]);
}

/**
 * AC-10: picks the unfiltered or filtered part. Until the mocktails stores
 * are read (hydration), the server's unfiltered part renders hidden by CSS
 * in either mocktails mode (the head script sets html[data-age] and
 * html[data-drinks] before paint), and a loading state shows there instead,
 * so the unfiltered numbers never flash.
 */
function MocktailsAware({ unfiltered, filtered }: { unfiltered: ReactNode; filtered: ReactNode }) {
  const tCommon = useTranslations("common");
  const { mocktailsOnly, ready } = useMocktailsQuery();

  if (ready) return <>{mocktailsOnly ? filtered : unfiltered}</>;
  return (
    <>
      <div data-mocktails="hide" data-drink-list="full" className="contents">
        {unfiltered}
      </div>
      <div data-creator-mocktails-loading className="flex justify-center py-four">
        <Spinner label={tCommon("loading")} />
      </div>
    </>
  );
}

/**
 * AC-6: the owner sees why their page isn't public, using the AC-7 status
 * line. Nothing shows when the page is live, or for anyone else.
 */
function OwnerPreviewBanner({ page }: { page: CreatorPage }) {
  const t = useTranslations("creators");
  if (!page.isOwner || page.ownerStatus === null || page.ownerStatus === "live") return null;
  return (
    <div role="status" className="rounded-medium border border-border bg-surface px-four py-three">
      <Text variant="body">{t(`status.${page.ownerStatus}`)}</Text>
    </div>
  );
}

function CreatorIdentity({ page }: { page: CreatorPage }) {
  const t = useTranslations("creators");
  const format = useFormatter();
  const since = format.dateTime(new Date(page.contributorSince), {
    month: "long",
    year: "numeric",
  });

  return (
    <header className="flex flex-col gap-two">
      <Text variant="display" as="h1" className="break-words">
        {page.displayName ?? t("nameNotApproved")}
      </Text>
      <Text variant="body" muted>
        {t("contributorSince", { date: since })}
      </Text>
    </header>
  );
}

function FilteredStats({ publicId }: { publicId: string }) {
  const t = useTranslations("creators");
  const tCommon = useTranslations("common");
  const filtered = useCreatorPage(publicId, { mocktailsOnly: true });

  if (filtered.data) return <CreatorStats page={filtered.data} />;
  if (filtered.isError) {
    return (
      <div className="flex flex-col items-start gap-two">
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("loadError")}
        </Text>
        <Button variant="secondary" onClick={() => filtered.refetch()}>
          {tCommon("retry")}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex justify-center py-four">
      <Spinner label={tCommon("loading")} />
    </div>
  );
}

function CreatorStats({ page }: { page: CreatorPage }) {
  const t = useTranslations("creators");
  const tRatings = useTranslations("ratings");
  const format = useFormatter();
  const average =
    page.ratingAverage === null ? null : format.number(page.ratingAverage, RATING_AVERAGE_FORMAT);

  return (
    <ul className="flex flex-wrap items-center gap-x-four gap-y-one">
      <li>
        <Text variant="body" as="span">
          {t("recipeCount", { count: page.recipeCount })}
        </Text>
      </li>
      <li className="flex items-center gap-two">
        {average === null ? (
          <Text variant="body" as="span" muted>
            {t("notEnoughRatings")}
          </Text>
        ) : (
          <>
            <StarRating
              value={page.ratingAverage ?? 0}
              size="small"
              label={tRatings("starsLabel", { average, count: page.ratingCount })}
            />
            <Text variant="body" as="span" aria-hidden="true">
              {tRatings("summary", { average, count: page.ratingCount })}
            </Text>
          </>
        )}
      </li>
      <li>
        <Text variant="body" as="span">
          {t("commentCount", { count: page.commentCount })}
        </Text>
      </li>
    </ul>
  );
}

function CreatorRecipes({
  publicId,
  mocktailsOnly,
  initialRecipes,
  emptyText,
}: {
  publicId: string;
  mocktailsOnly: boolean;
  initialRecipes: readonly CreatorRecipe[] | undefined;
  /** AC-10: shown when a filtered list comes back empty. */
  emptyText: string | null;
}) {
  const t = useTranslations("creators");
  const tCommon = useTranslations("common");
  const recipes = useCreatorRecipes(publicId, { mocktailsOnly, initialRecipes, enabled: true });

  // Offset paging can repeat a row when a recipe is approved mid browse.
  const rows = useMemo(
    () =>
      (recipes.data?.pages ?? []).reduce<readonly CreatorRecipe[]>(
        (loaded, next) => appendCreatorRecipes(loaded, next),
        [],
      ),
    [recipes.data],
  );

  const firstLoadFailed = recipes.isError && !recipes.isFetchNextPageError;

  if (firstLoadFailed) {
    return (
      <EmptyState
        title={t("loadError")}
        action={<Button onClick={() => recipes.refetch()}>{tCommon("retry")}</Button>}
      />
    );
  }
  if (recipes.isPending) {
    return (
      <div className="flex justify-center py-six">
        <Spinner label={t("loadingRecipes")} />
      </div>
    );
  }
  if (rows.length === 0 && emptyText !== null) {
    return <EmptyState title={emptyText} />;
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-three sm:grid-cols-3 md:grid-cols-4">
        {rows.map((recipe) => (
          <RecipeCard
            key={recipe.id}
            recipe={recipe}
            footer={<CreatorRecipeRating recipe={recipe} />}
          />
        ))}
      </div>
      <div className="flex flex-col items-center gap-two py-two">
        {recipes.isFetchNextPageError && (
          <Text variant="bodySmall" className="text-danger" role="alert">
            {t("loadMoreError")}
          </Text>
        )}
        {recipes.isFetchingNextPage ? (
          <Spinner label={t("loadingRecipes")} />
        ) : recipes.hasNextPage ? (
          <Button variant="secondary" onClick={() => recipes.fetchNextPage()}>
            {recipes.isFetchNextPageError ? tCommon("retry") : t("loadMore")}
          </Button>
        ) : null}
      </div>
    </>
  );
}

/** AC-2: the recipe's own average and count, the way the recipe page shows them. */
function CreatorRecipeRating({ recipe }: { recipe: CreatorRecipe }) {
  const t = useTranslations("creators");
  const tRatings = useTranslations("ratings");
  const format = useFormatter();

  if (recipe.ratingAverage === null || recipe.ratingCount === 0) {
    return (
      <Text variant="bodySmall" muted>
        {t("noRatings")}
      </Text>
    );
  }
  const average = format.number(recipe.ratingAverage, RATING_AVERAGE_FORMAT);
  return (
    <div className="flex items-center gap-two">
      <StarRating
        value={recipe.ratingAverage}
        size="small"
        label={tRatings("starsLabel", { average, count: recipe.ratingCount })}
      />
      <Text variant="bodySmall" muted aria-hidden="true">
        {tRatings("summary", { average, count: recipe.ratingCount })}
      </Text>
    </div>
  );
}
