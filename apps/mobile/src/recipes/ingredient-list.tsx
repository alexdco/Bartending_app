import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Platform, StyleSheet, View } from "react-native";

import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import {
  CONVERTIBLE_UNITS,
  buildHomeSwapsOpenedEvent,
  homeSwapDisplay,
  homeSwapPantryState,
  homeSwapsShownEventFor,
  lineAmountText,
  hasVolumeIngredient,
  isSupportedLocale,
  mocktailLineKey,
  pickHomeSwaps,
  unitLabel,
  type ConvertibleUnit,
  type HomeSwapDisplay,
  type MocktailLine,
  type MocktailVersion,
  type PickedHomeSwap,
  type RecipeIngredientDetail,
  type VersionLineMark,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { usePantry } from "@/pantry/use-pantry";
import { useAddPantryItem } from "@/pantry/use-pantry-mutations";
import { useShoppingList } from "@/shopping-list/use-shopping-list";
import { useAddShoppingListItem } from "@/shopping-list/use-shopping-list-mutations";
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

interface Row {
  readonly line: RecipeIngredientDetail;
  readonly mocktail: MocktailLine | null;
  readonly swapDisplay: HomeSwapDisplay;
  readonly swaps: readonly PickedHomeSwap[];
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

  // Spec 0076: while the switch is on, every row is a mocktail line, so the
  // name, amount, and pantry and shopping list actions follow the selected
  // swap (AC-3, AC-10).
  const baseRows = mocktail
    ? mocktail.lines.map((line) => ({ line, mocktail: line as MocktailLine | null }))
    : ingredients.map((line) => ({ line, mocktail: null as MocktailLine | null }));

  // Spec 0111: each line's home swaps, decided once by the shared rules.
  // The pantry is the same list the "In pantry" button reads (AC-2, AC-5).
  const pantryState = homeSwapPantryState({ items: pantry.data, isError: pantry.isError });
  const ownedIds = pantryState === "failed" ? null : pantryIds;
  const recipeIngredientIds = ingredients.map((line) => line.ingredientId);
  // AC-6: mocktail mode on means every line runs under the alcohol rule.
  const excludeAlcoholic = alcoholFree || mocktail !== null;
  const rows: readonly Row[] = baseRows.map(({ line, mocktail: mocktailLine }) => {
    const swaps = homeSwaps
      ? pickHomeSwaps({
          swaps: line.swaps,
          ownedIds,
          recipeIngredientIds,
          excludeAlcoholic,
          originalAllergens: line.allergens,
        })
      : [];
    const swapDisplay = homeSwapDisplay({
      isStaple: line.isStaple,
      isVersionLine: isVersion || !homeSwaps,
      // A mocktail line that is not "unchanged" is an alcoholic line (spec 0076).
      mocktailAlcoholicLine: mocktailLine !== null && mocktailLine.kind !== "unchanged",
      displayableCount: swaps.length,
      pantryState,
      inPantry: pantryIds.has(line.ingredientId),
    });
    return { line, mocktail: mocktailLine, swapDisplay, swaps };
  });

  // Spec 0111 AC-11: home_swaps_shown once per mounted page (the page is
  // keyed by recipe), counts frozen at the first open block;
  // home_swaps_opened once per line key. track() sends nothing while
  // analytics are off.
  const shownSent = useRef(false);
  const openedLines = useRef(new Set<string>());
  const shownEvent = homeSwaps
    ? homeSwapsShownEventFor({
        lines: rows.map((row) => ({ display: row.swapDisplay, picked: row.swaps })),
        mocktailMode: mocktail !== null,
        platform: Platform.OS,
      })
    : null;
  useEffect(() => {
    if (shownEvent === null || shownSent.current) {
      return;
    }
    shownSent.current = true;
    track(shownEvent.name, shownEvent.properties);
  });
  const onSwapsOpened = (line: RecipeIngredientDetail) => {
    const key = mocktailLineKey(line);
    if (openedLines.current.has(key)) {
      return;
    }
    openedLines.current.add(key);
    const event = buildHomeSwapsOpenedEvent({
      ingredientId: line.ingredientId,
      platform: Platform.OS,
    });
    track(event.name, event.properties);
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
                  disabled={inPantry}
                  onPress={() =>
                    addPantryItem.mutate({
                      ingredientId: ingredient.ingredientId,
                      name: ingredient.name,
                    })
                  }
                >
                  {inPantry ? "In pantry" : "Add to pantry"}
                </Button>
                {!inPantry && (
                  <Button
                    variant="secondary"
                    disabled={onShoppingList}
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
