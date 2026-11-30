import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  buildUnlockIngredientAddedToListEvent,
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
import { useMarkUnlockOwned } from "./use-mark-unlock-owned";
import { unlockIngredientsQueryKeyPrefix, useUnlockIngredients } from "./use-unlock-ingredients";

type RowAction = "add" | "owned";

const withId = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => new Set([...set, id]);
const withoutId = (set: ReadonlySet<string>, id: string): ReadonlySet<string> =>
  new Set([...set].filter((item) => item !== id));

export interface UnlockIngredientsSectionProps {
  readonly hasPantryItems: boolean;
  /** AC-7: the screen owns the "Unlocked N drinks" line so it outlives the section. */
  readonly onUnlocked: (unlockCount: number) => void;
  /** AC-7: any new ranking action clears that line. */
  readonly onAction: () => void;
}

// Spec 0070: "One more ingredient", the pantry list footer on mobile (AC-1).
export function UnlockIngredientsSection({
  hasPantryItems,
  onUnlocked,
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

  // Keyed by ingredient id so they survive a reorder after refetch.
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set());
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(new Set());
  const [rowErrors, setRowErrors] = useState<ReadonlyMap<string, RowAction>>(new Map());
  const [showAll, setShowAll] = useState(false);
  const inFlight = useRef<ReadonlySet<string>>(new Set());

  if (!hasPantryItems) {
    return null;
  }

  const rows = unlock.data ?? [];
  const plural = (key: string, count: number) =>
    t(key, { count, value: formatNumber(count, locale, 0) });

  const runRowAction = async (row: UnlockIngredient, action: RowAction) => {
    // AC-6, AC-7: one request per row at a time, both buttons disabled.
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

  // AC-1: no qualifiers, no section.
  if (rows.length === 0) {
    return null;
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
            </View>

            {error && (
              <Text variant="bodySmall" accessibilityRole="alert" style={{ color: theme.danger }}>
                {error === "add" ? t("pantry.unlockAddFailed") : t("pantry.unlockOwnedFailed")}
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
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.two,
    paddingTop: Spacing.four,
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
    gap: Spacing.two,
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.four,
  },
});
