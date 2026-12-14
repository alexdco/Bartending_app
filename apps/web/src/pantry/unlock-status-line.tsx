"use client";

import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useTranslations } from "next-intl";
import { buildUnlockIngredientRestoredEvent } from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { useRestoreUnlock } from "./use-restore-unlock";

/** Spec 0093: the pantry page's one status line under the gear section. */
export type UnlockStatus =
  /** Spec 0070 AC-7: after "I have it". */
  | { readonly kind: "unlocked"; readonly count: number }
  /** Spec 0093 AC-3: after a hide; only the latest hide can be undone. */
  | {
      readonly kind: "hidden";
      readonly ingredientId: string;
      readonly name: string;
      readonly unlockCount: number;
      readonly undoError: boolean;
    };

/** Clears the line when it names this ingredient (AC-3: one restore, one event). */
export const clearIfHidden =
  (ingredientId: string) =>
  (current: UnlockStatus | null): UnlockStatus | null =>
    current?.kind === "hidden" && current.ingredientId === ingredientId ? null : current;

export interface UnlockStatusLineProps {
  status: UnlockStatus | null;
  setStatus: Dispatch<SetStateAction<UnlockStatus | null>>;
}

export function UnlockStatusLine({ status, setStatus }: UnlockStatusLineProps) {
  const t = useTranslations("pantry");
  const restore = useRestoreUnlock();
  const [undoPending, setUndoPending] = useState(false);
  const inFlight = useRef(false);

  const undo = async (hidden: Extract<UnlockStatus, { kind: "hidden" }>) => {
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;
    setUndoPending(true);
    setStatus((current) =>
      current?.kind === "hidden" && current.ingredientId === hidden.ingredientId
        ? { ...current, undoError: false }
        : current,
    );
    try {
      await restore.mutateAsync({ ingredientId: hidden.ingredientId });
      // AC-14: after the write lands, with the count captured at hide time.
      const event = buildUnlockIngredientRestoredEvent({
        ingredient_id: hidden.ingredientId,
        unlock_count: hidden.unlockCount,
        source: "undo",
      });
      track(event.name, event.properties);
      setStatus(clearIfHidden(hidden.ingredientId));
    } catch {
      // AC-12: the line stays, with an error after the Undo button.
      setStatus((current) =>
        current?.kind === "hidden" && current.ingredientId === hidden.ingredientId
          ? { ...current, undoError: true }
          : current,
      );
    } finally {
      inFlight.current = false;
      setUndoPending(false);
    }
  };

  const text =
    status === null
      ? ""
      : status.kind === "unlocked"
        ? t("unlockedDrinks", { count: status.count })
        : t("unlockHidden", { name: status.name });

  return (
    <div className={status === null ? "sr-only" : "flex flex-wrap items-center gap-two"}>
      <Text variant="bodySmall" role="status">
        {text}
      </Text>
      {status?.kind === "hidden" && (
        <>
          <Button variant="secondary" disabled={undoPending} onClick={() => undo(status)}>
            {t("unlockUndo")}
          </Button>
          {status.undoError && (
            <Text variant="bodySmall" className="text-danger" role="alert">
              {t("unlockRestoreFailed")}
            </Text>
          )}
        </>
      )}
    </div>
  );
}
