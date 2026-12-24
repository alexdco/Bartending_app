import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { buildUnlockIngredientRestoredEvent, formatNumber } from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";
import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { useRestoreUnlock } from "./use-restore-unlock";

/** Spec 0093: the pantry screen's one status line above the unlock section. */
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

const withUndoError =
  (ingredientId: string, undoError: boolean) =>
  (current: UnlockStatus | null): UnlockStatus | null =>
    current?.kind === "hidden" && current.ingredientId === ingredientId
      ? { ...current, undoError }
      : current;

/** The line's text, also used by the screen for the screen reader announcement. */
export function useUnlockStatusText(): (status: UnlockStatus) => string {
  const { t } = useTranslation();
  const locale = useActiveLocale();
  return (status) =>
    status.kind === "unlocked"
      ? t("pantry.unlockedDrinks", {
          count: status.count,
          value: formatNumber(status.count, locale, 0),
        })
      : t("pantry.unlockHidden", { name: status.name });
}

export interface UnlockStatusLineProps {
  readonly status: UnlockStatus | null;
  readonly setStatus: Dispatch<SetStateAction<UnlockStatus | null>>;
}

export function UnlockStatusLine({ status, setStatus }: UnlockStatusLineProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const statusText = useUnlockStatusText();
  const restore = useRestoreUnlock();
  const [undoPending, setUndoPending] = useState(false);
  const inFlight = useRef(false);

  if (status === null) {
    return null;
  }

  const undo = async (hidden: Extract<UnlockStatus, { kind: "hidden" }>) => {
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;
    setUndoPending(true);
    setStatus(withUndoError(hidden.ingredientId, false));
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
      setStatus(withUndoError(hidden.ingredientId, true));
    } finally {
      inFlight.current = false;
      setUndoPending(false);
    }
  };

  return (
    <View style={styles.line}>
      <Text variant="bodySmall" accessibilityLiveRegion="polite">
        {statusText(status)}
      </Text>
      {status.kind === "hidden" && (
        <>
          <Button
            variant="secondary"
            disabled={undoPending}
            accessibilityState={{ disabled: undoPending }}
            onPress={() => undo(status)}
          >
            {t("pantry.unlockUndo")}
          </Button>
          {status.undoError && (
            <Text variant="bodySmall" accessibilityRole="alert" style={{ color: theme.danger }}>
              {t("pantry.unlockRestoreFailed")}
            </Text>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Spacing.two,
    paddingTop: Spacing.four,
  },
});
