"use client";

import { useMemo } from "react";
import { useFormatter, useTranslations } from "next-intl";
import {
  appendCreatorRecipes,
  RATING_AVERAGE_FORMAT,
  type CreatorPage,
  type CreatorRecipe,
} from "@bartendingapp/shared";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Link } from "@/i18n/navigation";
import { StarRating } from "@/ratings/star-rating";
import { RecipeCard } from "@/recipes/recipe-card";
import { useCreatorPage, useCreatorRecipes } from "./use-creator-page";

// Spec 0110 AC-1, AC-2, AC-18: a creator's page. The server already decided
// page versus 404 with the viewer's session and passes its rows as initial
// data. When the server's load failed, the client loads it itself and shows
// the error state with Retry, never the not found page.

export interface CreatorPageClientProps {
  publicId: string;
  /** Undefined when the server load failed (AC-18). */
  initialPage: CreatorPage | undefined;
  initialRecipes: readonly CreatorRecipe[] | undefined;
}

export function CreatorPageClient({
  publicId,
  initialPage,
  initialRecipes,
}: CreatorPageClientProps) {
  const t = useTranslations("creators");
  const tCommon = useTranslations("common");
  const page = useCreatorPage(publicId, initialPage);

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

  return (
    <div className="flex flex-col gap-six p-six">
      <BackButton />
      {page.data && <OwnerPreviewBanner page={page.data} />}
      {page.data ? (
        <CreatorHeader page={page.data} />
      ) : page.isError ? (
        <EmptyState
          title={t("loadError")}
          action={<Button onClick={() => page.refetch()}>{tCommon("retry")}</Button>}
        />
      ) : (
        <div className="flex justify-center py-six">
          <Spinner label={tCommon("loading")} />
        </div>
      )}
      {page.data && <CreatorRecipes publicId={publicId} initialRecipes={initialRecipes} enabled />}
    </div>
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

function CreatorHeader({ page }: { page: CreatorPage }) {
  const t = useTranslations("creators");
  const tRatings = useTranslations("ratings");
  const format = useFormatter();

  const since = format.dateTime(new Date(page.contributorSince), {
    month: "long",
    year: "numeric",
  });
  const average =
    page.ratingAverage === null ? null : format.number(page.ratingAverage, RATING_AVERAGE_FORMAT);

  return (
    <header className="flex flex-col gap-two">
      <Text variant="display" as="h1" className="break-words">
        {page.displayName ?? t("nameNotApproved")}
      </Text>
      <Text variant="body" muted>
        {t("contributorSince", { date: since })}
      </Text>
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
    </header>
  );
}

function CreatorRecipes({
  publicId,
  initialRecipes,
  enabled,
}: {
  publicId: string;
  initialRecipes: readonly CreatorRecipe[] | undefined;
  enabled: boolean;
}) {
  const t = useTranslations("creators");
  const tCommon = useTranslations("common");
  const recipes = useCreatorRecipes(publicId, initialRecipes, enabled);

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

  return (
    <section aria-labelledby="creator-recipes" className="flex flex-col gap-three">
      <Text variant="heading" as="h2" id="creator-recipes">
        {t("recipesHeading")}
      </Text>
      {firstLoadFailed ? (
        <EmptyState
          title={t("loadError")}
          action={<Button onClick={() => recipes.refetch()}>{tCommon("retry")}</Button>}
        />
      ) : recipes.isPending ? (
        <div className="flex justify-center py-six">
          <Spinner label={t("loadingRecipes")} />
        </div>
      ) : (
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
      )}
    </section>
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
