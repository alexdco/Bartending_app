import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { UseQueryResult } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  buildUnlockIngredientRestoredEvent,
  formatNumber,
  type UnlockDismissal,
} from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";
import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { useRestoreUnlock } from "./use-restore-unlock";

const withId = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => new Set([...set, id]);
const withoutId = (set: ReadonlySet<string>, id: string): ReadonlySet<string> =>
  new Set([...set].filter((item) => item !== id));

export interface UnlockHiddenListProps {
  readonly dismissals: UseQueryResult<readonly UnlockDismissal[]>;
  readonly open: boolean;
  readonly onToggle: () => void;
  /** AC-3: the screen clears the status line when it names this ingredient. */
  readonly onRestored: (ingredientId: string) => void;
}

// Spec 0093 AC-7, AC-8, AC-9, AC-12: the "Hidden (N)" toggle under the
// ranking, collapsed by default, with Show again on every entry.
export function UnlockHiddenList({
  dismissals,
  open,
  onToggle,
  onRestored,
}: UnlockHiddenListProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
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

  // AC-12: a failed load shows the toggle without a count, through the
  // `_zero` form; N is never 0 while the toggle shows otherwise.
  const count = dismissals.isError ? 0 : dismissals.data.length;

  return (
    <View style={styles.hidden}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        hitSlop={8}
        onPress={onToggle}
        style={styles.toggle}
      >
        <Text variant="bodySmall" style={[styles.toggleText, { color: theme.accent }]}>
          {t("pantry.unlockHiddenToggle", { count, value: formatNumber(count, locale, 0) })}
        </Text>
      </Pressable>

      {open &&
        (dismissals.isError ? (
          <View style={styles.errorLine}>
            <Text variant="bodySmall" accessibilityRole="alert" style={{ color: theme.danger }}>
              {t("pantry.unlockHiddenLoadError")}
            </Text>
            <Button variant="secondary" onPress={() => dismissals.refetch()}>
              {t("common.retry")}
            </Button>
          </View>
        ) : (
          dismissals.data.map((entry) => {
            const pending = pendingIds.has(entry.ingredientId);
            return (
              <View
                key={entry.ingredientId}
                style={[
                  styles.entry,
                  { borderColor: theme.border, backgroundColor: theme.surface },
                ]}
              >
                <View style={styles.entryRow}>
                  <View style={styles.entryText}>
                    <Text variant="body">{entry.name}</Text>
                    {entry.unlockCount !== null && (
                      <Text variant="bodySmall" muted>
                        {t("pantry.unlockCount", {
                          count: entry.unlockCount,
                          value: formatNumber(entry.unlockCount, locale, 0),
                        })}
                      </Text>
                    )}
                  </View>
                  <Button
                    variant="secondary"
                    disabled={pending}
                    accessibilityState={{ disabled: pending }}
                    onPress={() => showAgain(entry)}
                  >
                    {t("pantry.unlockShowAgain")}
                  </Button>
                </View>
                {errorIds.has(entry.ingredientId) && (
                  <Text
                    variant="bodySmall"
                    accessibilityRole="alert"
                    style={{ color: theme.danger }}
                  >
                    {t("pantry.unlockRestoreFailed")}
                  </Text>
                )}
              </View>
            );
          })
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: {
    gap: Spacing.two,
  },
  toggle: {
    alignSelf: "flex-start",
    minHeight: 44,
    justifyContent: "center",
  },
  toggleText: {
    textDecorationLine: "underline",
  },
  errorLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Spacing.two,
  },
  entry: {
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  entryRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  entryText: {
    flexShrink: 1,
    gap: Spacing.one,
  },
});
