"use client";

import Image from "next/image";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { isRecipeImageBucketUrl, recipeImageUrl } from "@bartendingapp/shared";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Link, useRouter } from "@/i18n/navigation";
import { CollectionNameForm } from "./collection-name-form";
import { useMadeItSummary } from "@/recipe-journal/use-recipe-journal";
import { useMyRecipeVersions } from "@/recipe-versions/use-recipe-versions";
import { useCollections, useCreateCollection, useFavoritesSummary } from "./use-collections";

// Spec 0073 AC-1 and AC-2: the Saved screen. Favorites is pinned first and
// opens the existing Favorites page; collections follow, most recently
// updated first. New collection opens the new collection's page.
// Spec 0079 AC-7: Made it is pinned directly under Favorites and always shows.
// Spec 0083 AC-10: My versions is pinned directly under Made it and always shows.

export function SavedPageClient() {
  const t = useTranslations("saved");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const collections = useCollections();
  const favorites = useFavoritesSummary();
  const madeIt = useMadeItSummary();
  const versions = useMyRecipeVersions();
  const tVersion = useTranslations("recipeVersion");
  const createCollection = useCreateCollection();
  const [creating, setCreating] = useState(false);

  const error = collections.error ?? favorites.error ?? madeIt.error ?? versions.error;
  const retry = () => {
    void collections.refetch();
    void favorites.refetch();
    void madeIt.refetch();
    void versions.refetch();
  };

  return (
    <div className="flex flex-col gap-four p-six">
      <BackButton />
      <Text variant="display" as="h1">
        {t("title")}
      </Text>

      {error ? (
        <EmptyState
          title={tCommon("somethingWentWrong")}
          description={t("loadError")}
          action={<Button onClick={retry}>{tCommon("retry")}</Button>}
        />
      ) : collections.data === undefined ||
        favorites.data === undefined ||
        madeIt.data === undefined ||
        versions.data === undefined ? (
        <div className="flex justify-center py-six">
          <Spinner label={t("loading")} />
        </div>
      ) : (
        <>
          {creating ? (
            <Card className="flex flex-col gap-three">
              <Text variant="heading" as="h2">
                {t("newCollection")}
              </Text>
              <CollectionNameForm
                submitLabel={t("create")}
                failedMessage={t("createFailed")}
                onCancel={() => setCreating(false)}
                onSubmit={async (name) => {
                  const result = await createCollection.mutateAsync(name);
                  if (result.ok) {
                    router.push(`/saved/${result.value.id}`);
                  }
                  return result;
                }}
              />
            </Card>
          ) : (
            <div className="flex flex-wrap items-center gap-three">
              <Button onClick={() => setCreating(true)}>{t("newCollection")}</Button>
              {collections.data.length === 0 && (
                <Text variant="body" muted>
                  {t("firstCollection")}
                </Text>
              )}
            </div>
          )}

          <ul className="flex flex-col gap-one">
            <SavedRow
              href="/favorites"
              name={t("favorites")}
              countLabel={t("drinkCount", { count: favorites.data.visibleCount })}
              coverImageUrl={favorites.data.coverImageUrl}
            />
            <SavedRow
              href="/saved/made-it"
              name={t("madeIt")}
              countLabel={t("makeCount", { count: madeIt.data.makeCount })}
              coverImageUrl={madeIt.data.coverImageUrl}
            />
            <SavedRow
              href="/saved/versions"
              name={tVersion("myVersionsTitle")}
              countLabel={tVersion("versionCount", { count: versions.data.length })}
              coverImageUrl={versions.data[0]?.originalImageUrl ?? null}
            />
            {collections.data.map((collection) => (
              <SavedRow
                key={collection.id}
                href={`/saved/${collection.id}`}
                name={collection.name}
                countLabel={t("drinkCount", { count: collection.visibleCount })}
                coverImageUrl={collection.coverImageUrl}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

interface SavedRowProps {
  href: string;
  name: string;
  countLabel: string;
  coverImageUrl: string | null;
}

function SavedRow({ href, name, countLabel, coverImageUrl }: SavedRowProps) {
  const cardImageUrl = recipeImageUrl(coverImageUrl, "card");
  return (
    <li>
      <Link
        href={href}
        className="flex items-center gap-three rounded-medium border border-border bg-surface px-three py-two hover:bg-surface-selected focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <span className="relative size-14 shrink-0 overflow-hidden rounded-small">
          <Image
            src={cardImageUrl ?? "/recipe-placeholder.svg"}
            alt=""
            fill
            sizes="56px"
            unoptimized={isRecipeImageBucketUrl(cardImageUrl)}
            className="object-cover"
          />
        </span>
        <span className="flex min-w-0 flex-col">
          <Text variant="body" as="span" className="truncate">
            {name}
          </Text>
          <Text variant="bodySmall" as="span" muted>
            {countLabel}
          </Text>
        </span>
      </Link>
    </li>
  );
}
