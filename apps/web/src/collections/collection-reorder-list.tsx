"use client";

import Image from "next/image";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useTranslations } from "next-intl";
import {
  buildCollectionReorderedEvent,
  isRecipeImageBucketUrl,
  recipeImageUrl,
  type RecipeSearchResult,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import {
  useCollectionOrder,
  useCollectionReorder,
  type ReorderMethod,
} from "./use-collection-reorder";

// Spec 0112 AC-3 to AC-6: Reorder mode. Every visible drink as a compact row
// with a drag handle (pointer and keyboard, through dnd-kit) plus Move up and
// Move down; each move saves right away and is announced once. A drop speaks
// through dnd-kit's own live region, a button move through ours. Rows are not
// links, and Remove is hidden here.

type Direction = "up" | "down";

interface HeldOrder {
  readonly base: readonly RecipeSearchResult[] | undefined;
  readonly list: readonly RecipeSearchResult[];
}

interface PendingFocus {
  readonly recipeId: string;
  readonly direction: Direction;
}

export function CollectionReorderList({ id, onDone }: { id: string; onDone: () => void }) {
  const t = useTranslations("saved");
  const tCommon = useTranslations("common");
  const order = useCollectionOrder(id);
  const reorder = useCollectionReorder(id);
  const [announcement, setAnnouncement] = useState("");
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocus = useRef<PendingFocus | null>(null);
  // The new order is shown from the move itself, in the same render that
  // clears the dragged row's transform. The query cache tells React a tick
  // later, and without this the dropped row could snap back for a frame.
  // Once the cache data changes, it wins again.
  const [held, setHeld] = useState<HeldOrder | null>(null);
  const recipes = useMemo(
    () => (held !== null && held.base === order.data ? held.list : (order.data ?? [])),
    [held, order.data],
  );
  const ids = useMemo(() => recipes.map((recipe) => recipe.id), [recipes]);
  const dndId = useId();
  // The Reorder button that opened this mode is gone, so focus moves to Done
  // (it stays mounted through loading, error, and the list).
  const doneRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    doneRef.current?.focus();
  }, []);
  // The pointer sensor covers mouse, touch, and pen. Only the handle starts a
  // drag, and its touch-action: none keeps a touch drag from scrolling.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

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

  const moveTo = (recipe: RecipeSearchResult, toIndex: number, method: ReorderMethod) => {
    const next = reorder.move(recipe.id, toIndex, method);
    if (next !== null) {
      setHeld({ base: order.data, list: next });
    }
    return next;
  };

  const handleButton = (recipe: RecipeSearchResult, index: number, direction: Direction) => {
    const next = moveTo(recipe, direction === "up" ? index - 1 : index + 1, "buttons");
    if (next !== null) {
      pendingFocus.current = { recipeId: recipe.id, direction };
      setAnnouncement(announceMove(recipe, next));
    }
  };

  // Every number here counts visible drinks only (AC-5). A drop is announced
  // from the list as it was before the move, where the target row's index is
  // the index the dropped drink ends at.
  const nameOf = (recipeId: UniqueIdentifier) =>
    recipes.find((recipe) => recipe.id === recipeId)?.name ?? "";
  const positionOf = (recipeId: UniqueIdentifier) => ids.indexOf(String(recipeId)) + 1;
  const total = recipes.length;
  // dnd-kit reports the row as over its own spot right after pick up, in the
  // same batch, and its live region keeps only the last text, so announcing
  // that would wipe out "Picked up". Speak only when the target changes;
  // undefined leaves the region as it is.
  const lastOverId = useRef<UniqueIdentifier | null>(null);
  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      lastOverId.current = active.id;
      return t("dragPickedUp", {
        drink: nameOf(active.id),
        position: positionOf(active.id),
        total,
      });
    },
    onDragOver: ({ active, over }) => {
      if (over === null || over.id === lastOverId.current) {
        return undefined;
      }
      lastOverId.current = over.id;
      return t("dragOver", { drink: nameOf(active.id), position: positionOf(over.id), total });
    },
    onDragEnd: ({ active, over }) =>
      over === null
        ? t("dragCancelled", { drink: nameOf(active.id), position: positionOf(active.id) })
        : over.id === active.id
          ? t("dragDroppedInPlace", { drink: nameOf(active.id), position: positionOf(active.id) })
          : t("moved", { drink: nameOf(active.id), position: positionOf(over.id), total }),
    onDragCancel: ({ active }) =>
      t("dragCancelled", { drink: nameOf(active.id), position: positionOf(active.id) }),
  };

  // Dropping a row back where it started sends nothing (AC-4): move returns
  // null without a write.
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (over === null || over.id === active.id) {
      return;
    }
    const recipe = recipes.find((item) => item.id === String(active.id));
    if (recipe !== undefined) {
      moveTo(recipe, ids.indexOf(String(over.id)), "drag");
    }
  };

  const handleDone = () => {
    reorder.writeOrderToCardView();
    // AC-11: Done only, never Back, and only after a saved move. Done is
    // disabled while a move is saving, so the counts are final here.
    const event = buildCollectionReorderedEvent(reorder.savedMoves);
    if (event !== null) {
      track(event.name, event.properties);
    }
    onDone();
  };

  const toolbar = (
    <div className="flex flex-wrap items-center gap-three">
      <Text variant="bodySmall" muted className="min-w-0 flex-1">
        {t("reorderIntro")}
      </Text>
      <Button
        ref={doneRef}
        onClick={handleDone}
        disabled={reorder.isSaving}
        aria-busy={reorder.isSaving}
      >
        {reorder.isSaving && (
          <span
            aria-hidden="true"
            className="inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
        )}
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
      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
        accessibility={{
          announcements,
          screenReaderInstructions: { draggable: t("dragInstructions") },
        }}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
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
        </SortableContext>
      </DndContext>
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
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: recipe.id, attributes: { roleDescription: t("reorderRoleDescription") } });
  // Vertical only: the sideways part of the pointer is dropped.
  const style = {
    transform: CSS.Transform.toString(transform === null ? null : { ...transform, x: 0 }),
    transition,
  };
  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`relative flex flex-wrap items-center gap-x-three gap-y-two rounded-medium border border-border bg-surface px-three py-two${
        isDragging ? " z-10 shadow-lg" : ""
      }`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={t("reorderHandleLabel", { drink: recipe.name })}
        className="flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-small text-text-muted hover:bg-surface-selected active:cursor-grabbing"
      >
        <GripIcon />
      </button>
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
      <div className="flex w-full shrink-0 justify-end gap-two sm:w-auto">
        <Button
          ref={(element) => registerButton("up", element)}
          variant="secondary"
          className="whitespace-nowrap"
          aria-label={t("moveUpLabel", { drink: recipe.name })}
          disabled={isFirst}
          onClick={() => onMove("up")}
        >
          {t("moveUp")}
        </Button>
        <Button
          ref={(element) => registerButton("down", element)}
          variant="secondary"
          className="whitespace-nowrap"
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

function GripIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <circle cx="7" cy="5" r="1.5" />
      <circle cx="13" cy="5" r="1.5" />
      <circle cx="7" cy="10" r="1.5" />
      <circle cx="13" cy="10" r="1.5" />
      <circle cx="7" cy="15" r="1.5" />
      <circle cx="13" cy="15" r="1.5" />
    </svg>
  );
}
