"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { RecipeSearchResult } from "@bartendingapp/shared";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Link, useRouter } from "@/i18n/navigation";
import { RecipeCard } from "@/recipes/recipe-card";
import { CollectionNameForm } from "./collection-name-form";
import { CollectionReorderList } from "./collection-reorder-list";
import { CollectionSharing } from "./collection-sharing";
import {
  useCollection,
  useCollectionRecipes,
  useDeleteCollection,
  useRemoveCollectionRecipe,
  useRenameCollection,
} from "./use-collections";

// Spec 0073 AC-3 and AC-5: one collection's drinks, in the owner's manual
// order (spec 0112), with rename, delete, remove, and Reorder for the owner. An id that isn't one of the
// user's collections shows "not available" in the page (no HTTP 404).

export function CollectionPageClient({ id, siteOrigin }: { id: string; siteOrigin: string }) {
  const t = useTranslations("saved");
  const tCommon = useTranslations("common");
  const collection = useCollection(id);

  if (collection.error) {
    return (
      <PageShell>
        <EmptyState
          title={tCommon("somethingWentWrong")}
          description={t("collectionLoadError")}
          action={<Button onClick={() => collection.refetch()}>{tCommon("retry")}</Button>}
        />
      </PageShell>
    );
  }

  if (collection.isPending) {
    return (
      <PageShell>
        <div className="flex justify-center py-six">
          <Spinner label={t("loading")} />
        </div>
      </PageShell>
    );
  }

  if (collection.data === null) {
    return (
      <PageShell>
        <EmptyState
          title={t("notAvailable")}
          action={
            <Link
              href="/saved"
              className="inline-flex items-center justify-center gap-two rounded-medium bg-accent px-four py-two text-label font-medium text-accent-text transition-colors hover:bg-accent-hover"
            >
              {t("goToSaved")}
            </Link>
          }
        />
      </PageShell>
    );
  }

  return (
    <CollectionView
      id={id}
      name={collection.data.name}
      shareToken={collection.data.shareToken}
      siteOrigin={siteOrigin}
    />
  );
}

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-four p-six">
      <BackButton />
      {children}
    </div>
  );
}

function CollectionView({
  id,
  name,
  shareToken,
  siteOrigin,
}: {
  id: string;
  name: string;
  shareToken: string | null;
  siteOrigin: string;
}) {
  const t = useTranslations("saved");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const rename = useRenameCollection(id);
  const remove = useDeleteCollection(id);
  const [renaming, setRenaming] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [reordering, setReordering] = useState(false);
  // Done unmounts itself, so focus goes back to the Reorder button.
  const [returnFocus, setReturnFocus] = useState(false);

  // Spec 0112 AC-3: Reorder mode keeps Back, the name, and errors; rename,
  // delete, and sharing are hidden until Done.
  if (reordering) {
    return (
      <PageShell>
        <Text variant="display" as="h1" className="min-w-0 break-words">
          {name}
        </Text>
        <CollectionReorderList
          id={id}
          onDone={() => {
            setReordering(false);
            setReturnFocus(true);
          }}
        />
      </PageShell>
    );
  }

  const handleDelete = async () => {
    if (!window.confirm(t("confirmDelete", { name }))) {
      return;
    }
    setDeleteFailed(false);
    try {
      const result = await remove.mutateAsync();
      if (result.ok) {
        router.push("/saved");
      } else {
        setDeleteFailed(true);
      }
    } catch (cause) {
      console.error("Collection delete failed", cause);
      setDeleteFailed(true);
    }
  };

  return (
    <PageShell>
      {renaming ? (
        <Card className="flex flex-col gap-three">
          <Text variant="heading" as="h1">
            {t("rename")}
          </Text>
          <CollectionNameForm
            initialName={name}
            submitLabel={tCommon("save")}
            failedMessage={t("renameFailed", { name })}
            onCancel={() => setRenaming(false)}
            onSubmit={async (next) => {
              const result = await rename.mutateAsync(next);
              if (result.ok) {
                setRenaming(false);
              }
              return result;
            }}
          />
        </Card>
      ) : (
        <div className="flex flex-wrap items-center gap-three">
          <Text variant="display" as="h1" className="min-w-0 break-words">
            {name}
          </Text>
          <div className="flex gap-two">
            <Button variant="secondary" onClick={() => setRenaming(true)}>
              {t("rename")}
            </Button>
            <Button variant="secondary" onClick={handleDelete} disabled={remove.isPending}>
              {tCommon("delete")}
            </Button>
          </div>
        </div>
      )}

      {deleteFailed && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("deleteFailed", { name })}
        </Text>
      )}

      <CollectionSharing id={id} name={name} shareToken={shareToken} siteOrigin={siteOrigin} />

      <CollectionRecipes
        id={id}
        onReorder={() => setReordering(true)}
        returnFocus={returnFocus}
        onFocusReturned={() => setReturnFocus(false)}
      />
    </PageShell>
  );
}

function CollectionRecipes({
  id,
  onReorder,
  returnFocus,
  onFocusReturned,
}: {
  id: string;
  onReorder: () => void;
  returnFocus: boolean;
  onFocusReturned: () => void;
}) {
  const t = useTranslations("saved");
  const tCommon = useTranslations("common");
  const { data, error, isPending, isFetchingNextPage, hasNextPage, fetchNextPage, refetch } =
    useCollectionRecipes(id, true);
  const removeRecipe = useRemoveCollectionRecipe(id);
  const [removeFailed, setRemoveFailed] = useState<string | null>(null);

  const recipes = useMemo(() => data?.pages.flat() ?? [], [data]);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const reorderRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (returnFocus && reorderRef.current !== null) {
      reorderRef.current.focus();
      onFocusReturned();
    }
  }, [returnFocus, onFocusReturned, recipes.length]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const handleRemove = (recipe: RecipeSearchResult) => {
    setRemoveFailed(null);
    removeRecipe.mutate(recipe, {
      onSuccess: (result) => {
        if (!result.ok) setRemoveFailed(recipe.name);
      },
      onError: () => setRemoveFailed(recipe.name),
    });
  };

  if (error) {
    return (
      <EmptyState
        title={tCommon("somethingWentWrong")}
        description={t("collectionLoadError")}
        action={<Button onClick={() => refetch()}>{tCommon("retry")}</Button>}
      />
    );
  }

  if (isPending) {
    return (
      <div className="flex justify-center py-six">
        <Spinner label={t("loading")} />
      </div>
    );
  }

  return (
    <>
      {removeFailed !== null && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("removeFailed", { drink: removeFailed })}
        </Text>
      )}
      {recipes.length === 0 ? (
        <EmptyState title={t("collectionEmpty")} />
      ) : (
        <>
          {/* Spec 0112 AC-3: the first page holds more than 2, so the loaded list decides. */}
          {recipes.length >= 2 && (
            <div className="flex justify-end">
              <Button ref={reorderRef} variant="secondary" onClick={onReorder}>
                {t("reorder")}
              </Button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-three sm:grid-cols-3 md:grid-cols-4">
            {recipes.map((recipe) => (
              <div key={recipe.id} className="flex flex-col gap-one">
                <RecipeCard recipe={recipe} />
                <Button
                  variant="secondary"
                  aria-label={t("removeLabel", { drink: recipe.name })}
                  onClick={() => handleRemove(recipe)}
                >
                  {t("remove")}
                </Button>
              </div>
            ))}
          </div>
          <div ref={sentinelRef} className="flex justify-center py-four">
            {isFetchingNextPage && <Spinner label={t("loadingMore")} />}
          </div>
        </>
      )}
    </>
  );
}
