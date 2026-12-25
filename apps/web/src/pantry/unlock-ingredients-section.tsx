"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  buildRecipeSlugPath,
  buildUnlockIngredientAddedToListEvent,
  buildUnlockIngredientDismissedEvent,
  buildUnlockIngredientMarkedOwnedEvent,
  splitUnlockPreview,
  UNLOCK_INGREDIENTS_VISIBLE,
  type UnlockIngredient,
} from "@bartendingapp/shared";
import { Link } from "@/i18n/navigation";
import { track } from "@/analytics/posthog-client";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { useAddShoppingListItem } from "@/shopping-list/use-shopping-list-mutations";
import { useDismissUnlock } from "./use-dismiss-unlock";
import { useMarkUnlockOwned } from "./use-mark-unlock-owned";
import { UnlockHiddenList } from "./unlock-hidden-list";
import { useUnlockDismissals } from "./use-unlock-dismissals";
import { unlockIngredientsQueryKeyPrefix, useUnlockIngredients } from "./use-unlock-ingredients";

type RowAction = "add" | "owned" | "hide";

const rowErrorKey = {
  add: "unlockAddFailed",
  owned: "unlockOwnedFailed",
  hide: "unlockHideFailed",
} as const;

// Spec 0093 AC-1: a 44px square icon button, the share and print icon style.
const hideButtonClass =
  "flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface text-text transition-colors hover:bg-surface-selected disabled:cursor-not-allowed disabled:opacity-50";

const withId = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => new Set([...set, id]);
const withoutId = (set: ReadonlySet<string>, id: string): ReadonlySet<string> =>
  new Set([...set].filter((item) => item !== id));

export interface UnlockIngredientsSectionProps {
  hasPantryItems: boolean;
  /** AC-7: the page owns the "Unlocked N drinks" line so it outlives the section. */
  onUnlocked: (unlockCount: number) => void;
  /** Spec 0093 AC-3: the "Campari hidden · Undo" line, set after the write lands. */
  onHidden: (row: { ingredientId: string; name: string; unlockCount: number }) => void;
  /** Spec 0093 AC-3: a Show again for the ingredient the line names clears it. */
  onRestored: (ingredientId: string) => void;
  /** AC-7: any new ranking action clears that line. */
  onAction: () => void;
}

// Spec 0070: "One more ingredient", the missing ingredients that each finish
// at least one recipe, ranked by how many.
export function UnlockIngredientsSection({
  hasPantryItems,
  onUnlocked,
  onHidden,
  onRestored,
  onAction,
}: UnlockIngredientsSectionProps) {
  const t = useTranslations("pantry");
  const tCommon = useTranslations("common");
  const queryClient = useQueryClient();
  const unlock = useUnlockIngredients({ enabled: hasPantryItems });
  const addToList = useAddShoppingListItem();
  const markOwned = useMarkUnlockOwned();
  const dismiss = useDismissUnlock();
  const dismissals = useUnlockDismissals({ enabled: hasPantryItems });

  // Keyed by ingredient id so they survive a reorder after refetch.
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set());
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(new Set());
  const [rowErrors, setRowErrors] = useState<ReadonlyMap<string, RowAction>>(new Map());
  const [showAll, setShowAll] = useState(false);
  // Spec 0093 AC-7, AC-9: collapsed by default, stays open after a Show
  // again, and closes once nothing is hidden, so it reopens collapsed.
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const inFlight = useRef<ReadonlySet<string>>(new Set());

  if (hiddenOpen && dismissals.isSuccess && dismissals.data.length === 0) {
    setHiddenOpen(false);
  }

  if (!hasPantryItems) {
    return null;
  }

  const rows = unlock.data ?? [];

  const runRowAction = async (row: UnlockIngredient, action: RowAction) => {
    // AC-6, AC-7: one request per row at a time, both buttons disabled. The
    // ref catches a second click that lands before the disabled render.
    if (inFlight.current.has(row.ingredientId)) {
      return;
    }
    inFlight.current = withId(inFlight.current, row.ingredientId);
    // AC-11: rank is the 1 based position in the full list at tap time.
    const eventProperties = {
      ingredient_id: row.ingredientId,
      unlock_count: row.unlockCount,
      rank: rows.findIndex((item) => item.ingredientId === row.ingredientId) + 1,
    };
    onAction();
    setPendingIds((current) => withId(current, row.ingredientId));
    setRowErrors((current) => new Map([...current].filter(([id]) => id !== row.ingredientId)));
    try {
      if (action === "add") {
        await addToList.mutateAsync({ ingredientId: row.ingredientId, name: row.name });
        const event = buildUnlockIngredientAddedToListEvent(eventProperties);
        track(event.name, event.properties);
        // Keep the row disabled until the ranking refetch shows "On your list".
        await queryClient.invalidateQueries(
          { queryKey: unlockIngredientsQueryKeyPrefix },
          { cancelRefetch: false },
        );
      } else if (action === "hide") {
        // Spec 0093 AC-2: the row leaves the cached ranking at once; on
        // failure the refetch brings it back with the error below (AC-12).
        await dismiss.mutateAsync({ row });
        const event = buildUnlockIngredientDismissedEvent(eventProperties);
        track(event.name, event.properties);
        onHidden({ ingredientId: row.ingredientId, name: row.name, unlockCount: row.unlockCount });
      } else {
        await markOwned.mutateAsync({ ingredientId: row.ingredientId });
        const event = buildUnlockIngredientMarkedOwnedEvent(eventProperties);
        track(event.name, event.properties);
        // AC-7: the count the user saw at tap time.
        onUnlocked(row.unlockCount);
      }
    } catch {
      setRowErrors((current) => new Map([...current, [row.ingredientId, action]]));
    } finally {
      inFlight.current = withoutId(inFlight.current, row.ingredientId);
      setPendingIds((current) => withoutId(current, row.ingredientId));
    }
  };

  const toggleExpanded = (ingredientId: string) =>
    setExpandedIds((current) =>
      current.has(ingredientId) ? withoutId(current, ingredientId) : withId(current, ingredientId),
    );

  const heading = (
    <Text variant="heading" as="h2" id="unlock-ingredients-heading">
      {t("unlockTitle")}
    </Text>
  );

  // AC-10: spinner while loading, Retry on failure; the rest of the page works.
  if (unlock.isLoading) {
    return (
      <section className="flex flex-col gap-two" aria-labelledby="unlock-ingredients-heading">
        {heading}
        <div className="flex justify-center py-four">
          <Spinner label={t("unlockLoading")} />
        </div>
      </section>
    );
  }

  if (unlock.error && rows.length === 0) {
    return (
      <section className="flex flex-col gap-two" aria-labelledby="unlock-ingredients-heading">
        {heading}
        <EmptyState
          title={tCommon("somethingWentWrong")}
          description={t("unlockLoadError")}
          action={<Button onClick={() => unlock.refetch()}>{tCommon("retry")}</Button>}
        />
      </section>
    );
  }

  // Spec 0093 AC-10: the toggle renders itself only once the hidden list
  // has loaded with entries, or failed (AC-12).
  const hiddenList = (
    <UnlockHiddenList
      dismissals={dismissals}
      open={hiddenOpen}
      onToggle={() => setHiddenOpen((current) => !current)}
      onRestored={onRestored}
    />
  );

  if (rows.length === 0) {
    // Spec 0093 AC-10: everything that would rank is hidden, so a slim form
    // keeps those entries restorable. Otherwise, 0070 AC-1: no section.
    const someHiddenWouldRank =
      dismissals.isSuccess && dismissals.data.some((entry) => entry.unlockCount !== null);
    if (!someHiddenWouldRank) {
      return null;
    }
    return (
      <section className="flex flex-col gap-two" aria-labelledby="unlock-ingredients-heading">
        {heading}
        <Text variant="bodySmall" muted>
          {t("unlockAllHidden")}
        </Text>
        {hiddenList}
      </section>
    );
  }

  const visibleRows = showAll ? rows : rows.slice(0, UNLOCK_INGREDIENTS_VISIBLE);

  return (
    <section className="flex flex-col gap-two" aria-labelledby="unlock-ingredients-heading">
      {heading}
      <ul className="flex flex-col gap-one">
        {visibleRows.map((row) => {
          const pending = pendingIds.has(row.ingredientId);
          const expanded = expandedIds.has(row.ingredientId);
          const error = rowErrors.get(row.ingredientId);
          const drinksId = `unlock-drinks-${row.ingredientId}`;
          const { shown, remaining } = splitUnlockPreview(row.previewRecipes, row.unlockCount);

          return (
            <li
              key={row.ingredientId}
              className="flex flex-col gap-two rounded-medium border border-border bg-surface px-three py-two"
            >
              <div className="flex flex-wrap items-center justify-between gap-two">
                <button
                  type="button"
                  className="flex min-w-0 flex-col items-start text-left"
                  aria-expanded={expanded}
                  aria-controls={drinksId}
                  onClick={() => toggleExpanded(row.ingredientId)}
                >
                  <Text variant="body">{row.name}</Text>
                  <Text variant="bodySmall" muted>
                    {t("unlockCount", { count: row.unlockCount })}
                  </Text>
                </button>
                <div className="flex flex-wrap gap-two">
                  <Button
                    variant="secondary"
                    disabled={pending || row.onShoppingList}
                    onClick={() => runRowAction(row, "add")}
                  >
                    {row.onShoppingList ? t("unlockOnList") : t("unlockAddToList")}
                  </Button>
                  <Button disabled={pending} onClick={() => runRowAction(row, "owned")}>
                    {t("unlockHaveIt")}
                  </Button>
                  <button
                    type="button"
                    className={hideButtonClass}
                    aria-label={t("unlockHide", { name: row.name })}
                    disabled={pending}
                    onClick={() => runRowAction(row, "hide")}
                  >
                    <HideIcon />
                  </button>
                </div>
              </div>

              {expanded && (
                <div id={drinksId} className="flex flex-col gap-one">
                  <ul className="flex flex-col gap-one">
                    {shown.map((recipe) => (
                      <li key={recipe.id}>
                        <Link
                          href={`/recipes/${buildRecipeSlugPath(recipe.id, recipe.name, recipe.baseName)}`}
                          className="text-body-small text-accent-soft underline"
                        >
                          {recipe.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {remaining > 0 && (
                    <Text variant="bodySmall" muted>
                      {t("unlockMoreDrinks", { count: remaining })}
                    </Text>
                  )}
                </div>
              )}

              {error && (
                <Text variant="bodySmall" className="text-danger" role="alert">
                  {t(rowErrorKey[error])}
                </Text>
              )}
            </li>
          );
        })}
      </ul>
      {!showAll && rows.length > UNLOCK_INGREDIENTS_VISIBLE && (
        <Button variant="secondary" className="self-start" onClick={() => setShowAll(true)}>
          {t("unlockShowMore")}
        </Button>
      )}
      {hiddenList}
    </section>
  );
}

function HideIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
