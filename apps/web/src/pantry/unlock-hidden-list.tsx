"use client";

import { useRef, useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { buildUnlockIngredientRestoredEvent, type UnlockDismissal } from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { useRestoreUnlock } from "./use-restore-unlock";

const withId = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => new Set([...set, id]);
const withoutId = (set: ReadonlySet<string>, id: string): ReadonlySet<string> =>
  new Set([...set].filter((item) => item !== id));

export interface UnlockHiddenListProps {
  dismissals: UseQueryResult<readonly UnlockDismissal[]>;
  open: boolean;
  onToggle: () => void;
  /** AC-3: the page clears the status line when it names this ingredient. */
  onRestored: (ingredientId: string) => void;
}

// Spec 0093 AC-7, AC-8, AC-9, AC-12: the "Hidden (N)" toggle under the
// ranking, collapsed by default, with Show again on every entry.
export function UnlockHiddenList({
  dismissals,
  open,
  onToggle,
  onRestored,
}: UnlockHiddenListProps) {
  const t = useTranslations("pantry");
  const tCommon = useTranslations("common");
  const restore = useRestoreUnlock();
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set());
  const [errorIds, setErrorIds] = useState<ReadonlySet<string>>(new Set());
  const inFlight = useRef<ReadonlySet<string>>(new Set());

  // AC-7: no guessed count while loading; no toggle when nothing is hidden.
  if (dismissals.isPending || (dismissals.isSuccess && dismissals.data.length === 0)) {
    return null;
  }

  const showAgain = async (entry: UnlockDismissal) => {
    if (inFlight.current.has(entry.ingredientId)) {
      return;
    }
    inFlight.current = withId(inFlight.current, entry.ingredientId);
    setPendingIds((current) => withId(current, entry.ingredientId));
    setErrorIds((current) => withoutId(current, entry.ingredientId));
    try {
      await restore.mutateAsync({ ingredientId: entry.ingredientId });
      // AC-14: the count the entry showed, null when it showed none.
      const event = buildUnlockIngredientRestoredEvent({
        ingredient_id: entry.ingredientId,
        unlock_count: entry.unlockCount,
        source: "hidden_list",
      });
      track(event.name, event.properties);
      onRestored(entry.ingredientId);
    } catch {
      setErrorIds((current) => withId(current, entry.ingredientId));
    } finally {
      inFlight.current = withoutId(inFlight.current, entry.ingredientId);
      setPendingIds((current) => withoutId(current, entry.ingredientId));
    }
  };

  // AC-12: a failed load shows the toggle without a count. The `=0` branch of
  // the message is that label; N is never 0 while the toggle shows otherwise.
  const count = dismissals.isError ? 0 : dismissals.data.length;

  return (
    <div className="flex flex-col gap-two">
      <button
        type="button"
        className="self-start py-one text-body-small text-accent underline"
        aria-expanded={open}
        aria-controls="unlock-hidden-list"
        onClick={onToggle}
      >
        {t("unlockHiddenToggle", { count })}
      </button>

      {open && (
        <div id="unlock-hidden-list">
          {dismissals.isError ? (
            <div className="flex flex-wrap items-center gap-two">
              <Text variant="bodySmall" className="text-danger" role="alert">
                {t("unlockHiddenLoadError")}
              </Text>
              <Button variant="secondary" onClick={() => dismissals.refetch()}>
                {tCommon("retry")}
              </Button>
            </div>
          ) : (
            <ul className="flex flex-col gap-one">
              {dismissals.data.map((entry) => (
                <li
                  key={entry.ingredientId}
                  className="flex flex-col gap-two rounded-medium border border-border bg-surface px-three py-two"
                >
                  <div className="flex flex-wrap items-center justify-between gap-two">
                    <div className="flex min-w-0 flex-col">
                      <Text variant="body">{entry.name}</Text>
                      {entry.unlockCount !== null && (
                        <Text variant="bodySmall" muted>
                          {t("unlockCount", { count: entry.unlockCount })}
                        </Text>
                      )}
                    </div>
                    <Button
                      variant="secondary"
                      disabled={pendingIds.has(entry.ingredientId)}
                      onClick={() => showAgain(entry)}
                    >
                      {t("unlockShowAgain")}
                    </Button>
                  </div>
                  {errorIds.has(entry.ingredientId) && (
                    <Text variant="bodySmall" className="text-danger" role="alert">
                      {t("unlockRestoreFailed")}
                    </Text>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
