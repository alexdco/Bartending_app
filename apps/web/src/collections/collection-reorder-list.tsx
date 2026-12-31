"use client";

import Image from "next/image";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  isRecipeImageBucketUrl,
  recipeImageUrl,
  type RecipeSearchResult,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import {
  useCollectionOrder,
  useCollectionReorder,
  type ReorderMethod,
  type SavedMoves,
} from "./use-collection-reorder";

// Spec 0112 AC-3, AC-5, AC-6: Reorder mode. Every visible drink as a compact
// row with Move up and Move down; each move saves right away and is
// announced once. Rows are not links, and Remove is hidden here.

type Direction = "up" | "down";

interface PendingFocus {
  readonly recipeId: string;
  readonly direction: Direction;
}

export function CollectionReorderList({
  id,
  onDone,
}: {
  id: string;
  onDone: (moves: SavedMoves) => void;
}) {
  const t = useTranslations("saved");
  const tCommon = useTranslations("common");
  const order = useCollectionOrder(id);
  const reorder = useCollectionReorder(id);
  const [announcement, setAnnouncement] = useState("");
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocus = useRef<PendingFocus | null>(null);
  const recipes = useMemo(() => order.data ?? [], [order.data]);

  // After a button move the row is re rendered in its new place: keep focus
  // on the pressed button, or on the row's other button when the pressed one
  // just became disabled (first or last row).
  useLayoutEffect(() => {
    const focus = pendingFocus.current;
    if (focus === null) {
      return;
    }
    pendingFocus.current = null;
    const index = recipes.findIndex((recipe) => recipe.id === focus.recipeId);
    const disabled = focus.direction === "up" ? index === 0 : index === recipes.length - 1;
    const direction: Direction = disabled
      ? focus.direction === "up"
        ? "down"
        : "up"
      : focus.direction;
    buttons.current.get(`${focus.recipeId}:${direction}`)?.focus();
  }, [recipes]);

  const announceMove = (recipe: RecipeSearchResult, next: readonly RecipeSearchResult[]) => {
    const position = next.findIndex((item) => item.id === recipe.id) + 1;
    return t("moved", { drink: recipe.name, position, total: next.length });
  };

  const moveTo = (recipe: RecipeSearchResult, toIndex: number, method: ReorderMethod) =>
    reorder.move(recipe.id, toIndex, method);

  const handleButton = (recipe: RecipeSearchResult, index: number, direction: Direction) => {
    const next = moveTo(recipe, direction === "up" ? index - 1 : index + 1, "buttons");
    if (next !== null) {
      pendingFocus.current = { recipeId: recipe.id, direction };
      setAnnouncement(announceMove(recipe, next));
    }
  };

  const handleDone = () => {
    reorder.writeOrderToCardView();
    onDone(reorder.savedMoves);
  };

  const toolbar = (
    <div className="flex flex-wrap items-center gap-three">
      <Text variant="bodySmall" muted className="min-w-0 flex-1">
        {t("reorderIntro")}
      </Text>
      <Button onClick={handleDone} disabled={reorder.isSaving} aria-busy={reorder.isSaving}>
        {reorder.isSaving ? t("savingOrder") : t("done")}
      </Button>
    </div>
  );

  if (order.error) {
    return (
      <>
        {toolbar}
        <EmptyState
          title={tCommon("somethingWentWrong")}
          description={t("collectionLoadError")}
          action={<Button onClick={() => order.refetch()}>{tCommon("retry")}</Button>}
        />
      </>
    );
  }

  if (order.isPending) {
    return (
      <>
        {toolbar}
        <div className="flex justify-center py-six">
          <Spinner label={t("loading")} />
        </div>
      </>
    );
  }

  return (
    <>
      {toolbar}
      {reorder.failedDrink !== null && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("moveFailed", { drink: reorder.failedDrink })}
        </Text>
      )}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
      <ol className="flex flex-col gap-two">
        {recipes.map((recipe, index) => (
          <ReorderRow
            key={recipe.id}
            recipe={recipe}
            isFirst={index === 0}
            isLast={index === recipes.length - 1}
            registerButton={(direction, element) => {
              const key = `${recipe.id}:${direction}`;
              if (element === null) {
                buttons.current.delete(key);
              } else {
                buttons.current.set(key, element);
              }
            }}
            onMove={(direction) => handleButton(recipe, index, direction)}
          />
        ))}
      </ol>
    </>
  );
}

function ReorderRow({
  recipe,
  isFirst,
  isLast,
  registerButton,
  onMove,
}: {
  recipe: RecipeSearchResult;
  isFirst: boolean;
  isLast: boolean;
  registerButton: (direction: Direction, element: HTMLButtonElement | null) => void;
  onMove: (direction: Direction) => void;
}) {
  const t = useTranslations("saved");
  const cardImageUrl = recipeImageUrl(recipe.imageUrl, "card");
  return (
    <li className="flex items-center gap-three rounded-medium border border-border bg-surface px-three py-two">
      <span className="relative size-12 shrink-0 overflow-hidden rounded-small">
        <Image
          src={cardImageUrl ?? "/recipe-placeholder.svg"}
          alt=""
          fill
          sizes="48px"
          unoptimized={isRecipeImageBucketUrl(cardImageUrl)}
          className="object-cover"
        />
      </span>
      <Text variant="body" as="span" className="min-w-0 flex-1 truncate">
        {recipe.name}
      </Text>
      <div className="flex shrink-0 gap-two">
        <Button
          ref={(element) => registerButton("up", element)}
          variant="secondary"
          aria-label={t("moveUpLabel", { drink: recipe.name })}
          disabled={isFirst}
          onClick={() => onMove("up")}
        >
          {t("moveUp")}
        </Button>
        <Button
          ref={(element) => registerButton("down", element)}
          variant="secondary"
          aria-label={t("moveDownLabel", { drink: recipe.name })}
          disabled={isLast}
          onClick={() => onMove("down")}
        >
          {t("moveDown")}
        </Button>
      </div>
    </li>
  );
}
