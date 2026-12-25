"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { COLLECTION_LIMIT, type CollectionError } from "@bartendingapp/shared";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { LinkButton } from "@/components/link-button";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { useRouter } from "@/i18n/navigation";
import { RecipeCard } from "@/recipes/recipe-card";
import { SharedCollectionUnavailable } from "./shared-collection-unavailable";
import {
  useCopySharedCollection,
  useSharedCollection,
  useSharedCollectionRecipes,
} from "./use-collections";

// Spec 0073 AC-8 to AC-10: the shared page. The server already confirmed the
// link was live and passed its name and owner line; the client refetches
// with the viewer's session for the current name, the owner check (Manage
// vs Save a copy), and the drinks under the viewer's mocktails mode. If the
// link dies between the two, the AC-9 message replaces the list.

export function SharedCollectionPageClient({
  token,
  initialName,
  initialOwnerDisplayName,
}: {
  token: string;
  initialName: string;
  initialOwnerDisplayName: string | null;
}) {
  const t = useTranslations("saved");
  const tCommon = useTranslations("common");
  const shared = useSharedCollection(token);

  if (shared.data === null) {
    return (
      <div className="flex flex-col gap-four p-six">
        <BackButton />
        <SharedCollectionUnavailable />
      </div>
    );
  }

  const name = shared.data?.name ?? initialName;
  const ownerDisplayName =
    shared.data === undefined ? initialOwnerDisplayName : shared.data.ownerDisplayName;

  return (
    <div className="flex flex-col gap-four p-six">
      <BackButton />
      <div className="flex flex-wrap items-center gap-three">
        <div className="flex min-w-0 flex-col gap-one">
          <Text variant="display" as="h1" className="break-words">
            {name}
          </Text>
          {ownerDisplayName !== null && (
            <Text variant="body" muted>
              {t("sharedBy", { name: ownerDisplayName })}
            </Text>
          )}
        </div>
        {shared.data && (
          <SharedCollectionAction token={token} ownedId={shared.data.ownedCollectionId} />
        )}
      </div>

      {shared.error ? (
        <EmptyState
          title={tCommon("somethingWentWrong")}
          description={t("collectionLoadError")}
          action={<Button onClick={() => shared.refetch()}>{tCommon("retry")}</Button>}
        />
      ) : shared.data === undefined ? (
        <div className="flex justify-center py-six">
          <Spinner label={t("loading")} />
        </div>
      ) : (
        <SharedCollectionRecipes token={token} />
      )}
    </div>
  );
}

const COPY_ERROR_KEYS: Partial<Record<CollectionError, "collectionLimit">> = {
  collection_limit: "collectionLimit",
};

/** AC-10: the owner manages their own collection; anyone else saves a copy and opens it. */
function SharedCollectionAction({ token, ownedId }: { token: string; ownedId: string | null }) {
  const t = useTranslations("saved");
  const router = useRouter();
  const copy = useCopySharedCollection(token);
  const [copyError, setCopyError] = useState<string | null>(null);

  if (ownedId !== null) {
    return <LinkButton href={`/saved/${ownedId}`}>{t("manageCollection")}</LinkButton>;
  }

  const handleCopy = async () => {
    setCopyError(null);
    try {
      const result = await copy.mutateAsync();
      if (result.ok) {
        router.push(`/saved/${result.value.collectionId}`);
        return;
      }
      // not_found: the hook refetches and the page shows the AC-9 message instead.
      if (result.error !== "not_found") {
        const key = COPY_ERROR_KEYS[result.error];
        setCopyError(key ? t(key, { max: COLLECTION_LIMIT }) : t("copyFailed"));
      }
    } catch (cause) {
      console.error("Collection copy failed", cause);
      setCopyError(t("copyFailed"));
    }
  };

  return (
    <div className="flex flex-col gap-one">
      <Button onClick={handleCopy} disabled={copy.isPending}>
        {t("saveCopy")}
      </Button>
      {copyError !== null && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {copyError}
        </Text>
      )}
    </div>
  );
}

function SharedCollectionRecipes({ token }: { token: string }) {
  const t = useTranslations("saved");
  const tCommon = useTranslations("common");
  const { data, error, isPending, isFetchingNextPage, hasNextPage, fetchNextPage, refetch } =
    useSharedCollectionRecipes(token, true);

  const recipes = useMemo(() => data?.pages.flat() ?? [], [data]);
  const sentinelRef = useRef<HTMLDivElement>(null);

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

  if (recipes.length === 0) {
    return <EmptyState title={t("sharedEmpty")} />;
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-three sm:grid-cols-3 md:grid-cols-4">
        {recipes.map((recipe) => (
          <RecipeCard key={recipe.id} recipe={recipe} />
        ))}
      </div>
      <div ref={sentinelRef} className="flex justify-center py-four">
        {isFetchingNextPage && <Spinner label={t("loadingMore")} />}
      </div>
    </>
  );
}
