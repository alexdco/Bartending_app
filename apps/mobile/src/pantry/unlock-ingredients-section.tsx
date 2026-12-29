import { useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  buildUnlockIngredientAddedToListEvent,
  buildUnlockIngredientDismissedEvent,
  buildUnlockIngredientMarkedOwnedEvent,
  formatNumber,
  splitUnlockPreview,
  UNLOCK_INGREDIENTS_VISIBLE,
  type UnlockIngredient,
} from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { useAddShoppingListItem } from "@/shopping-list/use-shopping-list-mutations";
import { UnlockHiddenList } from "./unlock-hidden-list";
import { useDismissUnlock } from "./use-dismiss-unlock";
import { useMarkUnlockOwned } from "./use-mark-unlock-owned";
import { useUnlockDismissals } from "./use-unlock-dismissals";
import { unlockIngredientsQueryKeyPrefix, useUnlockIngredients } from "./use-unlock-ingredients";

type RowAction = "add" | "owned" | "hide";

const rowErrorKey = {
  add: "pantry.unlockAddFailed",
  owned: "pantry.unlockOwnedFailed",
  hide: "pantry.unlockHideFailed",
} as const;

const withId = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => new Set([...set, id]);
const withoutId = (set: ReadonlySet<string>, id: string): ReadonlySet<string> =>
  new Set([...set].filter((item) => item !== id));

export interface UnlockIngredientsSectionProps {
  readonly hasPantryItems: boolean;
  /** Shown when there is nothing to suggest, so its tab is never blank (spec 0108 AC-3). */
  readonly empty: ReactNode;
  /** AC-7: the screen owns the "Unlocked N drinks" line so it outlives the section. */
  readonly onUnlocked: (unlockCount: number) => void;
  /** Spec 0093 AC-3: the "Campari hidden · Undo" line, set after the write lands. */
  readonly onHidden: (row: { ingredientId: string; name: string; unlockCount: number }) => void;
  /** Spec 0093 AC-3: a Show again for the ingredient the line names clears it. */
  readonly onRestored: (ingredientId: string) => void;
  /** AC-7: any new ranking action clears that line. */
  readonly onAction: () => void;
}

// Spec 0070: "One more ingredient", a tab of Pantry on mobile (AC-1, spec 0108 AC-3).
export function UnlockIngredientsSection({
  hasPantryItems,
  empty,
  onUnlocked,
  onHidden,
  onRestored,
  onAction,
}: UnlockIngredientsSectionProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const locale = useActiveLocale();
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
    return empty;
  }

  const rows = unlock.data ?? [];
  const plural = (key: string, count: number) =>
    t(key, { count, value: formatNumber(count, locale, 0) });

  const runRowAction = async (row: UnlockIngredient, action: RowAction) => {
    // AC-6, AC-7: one request per row at a time, all three buttons disabled.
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
    <Text variant="heading" accessibilityRole="header">
      {t("pantry.unlockTitle")}
    </Text>
  );

  // AC-10: spinner while loading, Retry on failure; the pantry list still works.
  if (unlock.isLoading) {
    return (
      <View style={styles.section}>
        {heading}
        <View style={styles.centered}>
          <Spinner label={t("pantry.unlockLoading")} />
        </View>
      </View>
    );
  }

  if (unlock.error && rows.length === 0) {
    return (
      <View style={styles.section}>
        {heading}
        <EmptyState
          title={t("common.somethingWentWrong")}
          description={t("pantry.unlockLoadError")}
          action={<Button onPress={() => unlock.refetch()}>{t("common.retry")}</Button>}
        />
      </View>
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
    // keeps those entries restorable. Otherwise, the empty state.
    const someHiddenWouldRank =
      dismissals.isSuccess && dismissals.data.some((entry) => entry.unlockCount !== null);
    if (!someHiddenWouldRank) {
      return empty;
    }
    return (
      <View style={styles.section}>
        {heading}
        <Text variant="bodySmall" muted>
          {t("pantry.unlockAllHidden")}
        </Text>
        {hiddenList}
      </View>
    );
  }

  const visibleRows = showAll ? rows : rows.slice(0, UNLOCK_INGREDIENTS_VISIBLE);

  return (
    <View style={styles.section}>
      {heading}
      {visibleRows.map((row) => {
        const pending = pendingIds.has(row.ingredientId);
        const expanded = expandedIds.has(row.ingredientId);
        const error = rowErrors.get(row.ingredientId);
        const { shown, remaining } = splitUnlockPreview(row.previewRecipes, row.unlockCount);

        return (
          <View
            key={row.ingredientId}
            style={[styles.row, { borderColor: theme.border, backgroundColor: theme.surface }]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              onPress={() => toggleExpanded(row.ingredientId)}
              style={styles.rowHeader}
            >
              <Text variant="body">{row.name}</Text>
              <Text variant="bodySmall" muted>
                {plural("pantry.unlockCount", row.unlockCount)}
              </Text>
            </Pressable>

            {expanded && (
              <View style={styles.drinks}>
                {shown.map((recipe) => (
                  <Pressable
                    key={recipe.id}
                    accessibilityRole="link"
                    hitSlop={8}
                    onPress={() =>
                      router.push({ pathname: "/recipe/[id]", params: { id: recipe.id } })
                    }
                  >
                    <Text variant="bodySmall" style={{ color: theme.accent }}>
                      {recipe.name}
                    </Text>
                  </Pressable>
                ))}
                {remaining > 0 && (
                  <Text variant="bodySmall" muted>
                    {plural("pantry.unlockMoreDrinks", remaining)}
                  </Text>
                )}
              </View>
            )}

            <View style={styles.actions}>
              <Button
                variant="secondary"
                disabled={pending || row.onShoppingList}
                accessibilityState={{ disabled: pending || row.onShoppingList }}
                onPress={() => runRowAction(row, "add")}
              >
                {row.onShoppingList ? t("pantry.unlockOnList") : t("pantry.unlockAddToList")}
              </Button>
              <Button
                disabled={pending}
                accessibilityState={{ disabled: pending }}
                onPress={() => runRowAction(row, "owned")}
              >
                {t("pantry.unlockHaveIt")}
              </Button>
              {/* Spec 0093 AC-1: a 44 point square icon button, the share icon style. */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("pantry.unlockHide", { name: row.name })}
                accessibilityState={{ disabled: pending }}
                disabled={pending}
                onPress={() => runRowAction(row, "hide")}
                style={(state) => [
                  styles.hideButton,
                  {
                    borderColor: theme.border,
                    backgroundColor: theme.surface,
                    opacity: pending ? 0.5 : state.pressed ? 0.85 : 1,
                  },
                ]}
              >
                <SymbolView
                  name={{ ios: "xmark", android: "close", web: "close" }}
                  size={20}
                  tintColor={theme.text}
                />
              </Pressable>
            </View>

            {error && (
              <Text variant="bodySmall" accessibilityRole="alert" style={{ color: theme.danger }}>
                {t(rowErrorKey[error])}
              </Text>
            )}
          </View>
        );
      })}
      {!showAll && rows.length > UNLOCK_INGREDIENTS_VISIBLE && (
        <Button variant="secondary" onPress={() => setShowAll(true)}>
          {t("pantry.unlockShowMore")}
        </Button>
      )}
      {hiddenList}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.two,
  },
  row: {
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  rowHeader: {
    gap: Spacing.one,
  },
  drinks: {
    gap: Spacing.one,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Spacing.two,
  },
  hideButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.four,
  },
});
