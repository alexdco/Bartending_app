import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Platform, StyleSheet, View } from "react-native";

import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import {
  CONVERTIBLE_UNITS,
  homeSwapRows,
  homeSwapsOpenedStep,
  homeSwapsShownStep,
  lineAmountText,
  hasVolumeIngredient,
  isSupportedLocale,
  mocktailLineKey,
  unitLabel,
  type ConvertibleUnit,
  type MocktailVersion,
  type RecipeIngredientDetail,
  type VersionLineMark,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { usePantry } from "@/pantry/use-pantry";
import { useAddPantryItem } from "@/pantry/use-pantry-mutations";
import { useShoppingList } from "@/shopping-list/use-shopping-list";
import { useAddShoppingListItem } from "@/shopping-list/use-shopping-list-mutations";
import { useIsOnline } from "@/offline/online-status";
import { useHomeSwapAnalytics } from "./home-swap-analytics";
import { HomeSwapBlock } from "./home-swaps";
import { MocktailLineDetails, selectedRatio, useSwapAmountText } from "./mocktail-line-details";

export interface IngredientListProps {
  ingredients: readonly RecipeIngredientDetail[];
  /** The mocktail version while the switch is on (spec 0076); null shows the original. */
  mocktail: MocktailVersion | null;
  onPick: (lineKey: string, substituteIngredientId: string) => void;
  /** The single serving toggle unit, held by the recipe screen so the batch panel can follow it (spec 0035 AC-6). */
  unit: ConvertibleUnit;
  onUnitChange: (unit: ConvertibleUnit) => void;
  /**
   * Spec 0083 AC-6: set while a recipe version is shown, one mark per line.
   * Version lines get no pantry or shopping list actions.
   */
  versionMarks?: readonly VersionLineMark[];
  /** `alcoholic_status = 'non_alcoholic'`: the alcohol rule applies to every swap (spec 0111 AC-3). */
  alcoholFree: boolean;
  /** False where no home swaps belong (spec 0111 AC-7). Defaults to true. */
  homeSwaps?: boolean;
}

export function IngredientList({
  ingredients,
  mocktail,
  onPick,
  unit,
  onUnitChange,
  versionMarks,
  alcoholFree,
  homeSwaps = true,
}: IngredientListProps) {
  const isVersion = versionMarks !== undefined;
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const locale = isSupportedLocale(i18n.language) ? i18n.language : "en";
  const swapAmountText = useSwapAmountText(unit, locale);
  const pantry = usePantry();
  const addPantryItem = useAddPantryItem();
  const pantryIds = new Set((pantry.data ?? []).map((item) => item.ingredientId));
  const shoppingList = useShoppingList();
  const addShoppingListItem = useAddShoppingListItem();
  const shoppingListIds = new Set((shoppingList.data ?? []).map((item) => item.ingredientId));
  // Spec 0114 AC-9: pantry and list data aren't saved, so offline both
  // buttons show, disabled, whether or not the item is owned.
  const online = useIsOnline();
  const unavailableLabel = online ? undefined : t("offline.unavailable");

  // Spec 0076 and 0111: each row is a mocktail line while the switch is on,
  // with its home swaps decided once by the shared rules. The pantry is the
  // same list the "In pantry" button reads (AC-2, AC-5).
  const rows = homeSwapRows({
    ingredients,
    mocktail,
    pantry: { items: pantry.data, isError: pantry.isError },
    alcoholFree,
    homeSwaps,
    isVersion,
  });

  // Spec 0111 AC-11: home_swaps_shown once per recipe screen (the screen holds
  // the state, so a remount never resends), counts frozen at the first open block;
  // home_swaps_opened once per line key. track() sends nothing while
  // analytics are off.
  const analyticsRef = useHomeSwapAnalytics();
  useEffect(() => {
    if (!homeSwaps) {
      return;
    }
    const step = homeSwapsShownStep(analyticsRef.current, {
      rows,
      mocktailMode: mocktail !== null,
      platform: Platform.OS,
    });
    analyticsRef.current = step.state;
    if (step.event) {
      track(step.event.name, step.event.properties);
    }
  });
  const onSwapsOpened = (line: RecipeIngredientDetail) => {
    const step = homeSwapsOpenedStep(analyticsRef.current, { line, platform: Platform.OS });
    analyticsRef.current = step.state;
    if (step.event) {
      track(step.event.name, step.event.properties);
    }
  };

  // A recipe written only in parts has nothing to convert, so no toggle (spec 0035 AC-4).
  const hasConvertible = hasVolumeIngredient(rows.map((row) => row.line));

  return (
    <View style={styles.list}>
      {hasConvertible && (
        <View style={styles.unitRow} accessibilityRole="tablist">
          {CONVERTIBLE_UNITS.map((candidate) => (
            <Chip
              key={candidate}
              selected={unit === candidate}
              onSelectedChange={() => onUnitChange(candidate)}
            >
              {unitLabel(candidate, locale)}
            </Chip>
          ))}
        </View>
      )}
      {rows.map(({ line: ingredient, mocktail: mocktailLine, swapDisplay, swaps }, index) => {
        const mark = versionMarks?.[index];
        // Spec 0083 AC-6, AC-23: the mark is text, not color alone.
        const markText =
          mark === "changed"
            ? t("recipeVersion.markChanged")
            : mark === "added"
              ? t("recipeVersion.markAdded")
              : null;
        const inPantry = pantryIds.has(ingredient.ingredientId);
        const onShoppingList = shoppingListIds.has(ingredient.ingredientId);
        const swapped = mocktailLine?.kind === "swapped" ? mocktailLine : null;
        // A swapped line shows its adjusted amount (spec 0076 AC-3, AC-4).
        const amount = swapped
          ? swapAmountText({ ...swapped, ratio: selectedRatio(swapped) })
          : lineAmountText(ingredient, unit, locale);
        // AC-16: a swapped line reads as "{swap}, replaces {original}, {amount}".
        const swappedLabel = swapped?.original
          ? amount
            ? t("mocktail.swappedLineLabel", {
                swap: ingredient.name,
                original: swapped.original.name,
                amount,
              })
            : t("mocktail.swappedLineLabelNoAmount", {
                swap: ingredient.name,
                original: swapped.original.name,
              })
          : undefined;
        return (
          // Keyed by line, never by ingredient: two lines can swap to the
          // same ingredient (spec 0076 AC-9).
          <View key={mocktailLineKey(ingredient)} style={styles.row}>
            <View style={styles.lineText}>
              <Text variant="body" accessibilityLabel={swappedLabel}>
                {amount ? `${amount} ` : ""}
                {ingredient.name}
              </Text>
              {markText && (
                <Text variant="label" muted>
                  {markText}
                </Text>
              )}
              {mocktailLine && (
                <MocktailLineDetails
                  line={mocktailLine}
                  unit={unit}
                  locale={locale}
                  onPick={onPick}
                />
              )}
              {(swapDisplay === "open" || swapDisplay === "collapsed") && (
                <HomeSwapBlock
                  line={ingredient}
                  picked={swaps}
                  unit={unit}
                  locale={locale}
                  display={swapDisplay}
                  onOpened={() => onSwapsOpened(ingredient)}
                />
              )}
            </View>
            {/* A staple (Ice, Water) is always on hand: no pantry or shopping list actions (spec 0036, AC-10). */}
            {!ingredient.isStaple && !isVersion && (
              <View style={styles.actions}>
                <Button
                  variant={inPantry ? "secondary" : "primary"}
                  disabled={inPantry || !online}
                  accessibilityLabel={unavailableLabel}
                  onPress={() =>
                    addPantryItem.mutate({
                      ingredientId: ingredient.ingredientId,
                      name: ingredient.name,
                    })
                  }
                >
                  {inPantry ? "In pantry" : "Add to pantry"}
                </Button>
                {(!inPantry || !online) && (
                  <Button
                    variant="secondary"
                    disabled={onShoppingList || !online}
                    accessibilityLabel={unavailableLabel}
                    onPress={() =>
                      addShoppingListItem.mutate({
                        ingredientId: ingredient.ingredientId,
                        name: ingredient.name,
                      })
                    }
                  >
                    {onShoppingList ? "On list" : "Add to list"}
                  </Button>
                )}
              </View>
            )}
          </View>
        );
      })}
      {addPantryItem.isError && (
        <Text variant="bodySmall" style={{ color: theme.danger }}>
          Couldn&apos;t add that ingredient. Check your connection and try again.
        </Text>
      )}
      {addShoppingListItem.isError && (
        <Text variant="bodySmall" style={{ color: theme.danger }}>
          Couldn&apos;t add that ingredient to your shopping list. Check your connection and try
          again.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: Spacing.one,
  },
  unitRow: {
    flexDirection: "row",
    gap: Spacing.one,
  },
  // On a narrow screen the buttons wrap under the name, left aligned, instead
  // of squeezing their labels into broken words.
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  lineText: {
    flexShrink: 1,
    gap: Spacing.half,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Spacing.one,
  },
});
