import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import {
  CONVERTIBLE_UNITS,
  hasVolumeIngredient,
  isSupportedLocale,
  mocktailLineKey,
  unitLabel,
  type ConvertibleUnit,
  type MocktailLine,
  type MocktailVersion,
  type RecipeIngredientDetail,
  type VersionLineMark,
} from "@bartendingapp/shared";
import { usePantry } from "@/pantry/use-pantry";
import { useAddPantryItem } from "@/pantry/use-pantry-mutations";
import { useShoppingList } from "@/shopping-list/use-shopping-list";
import { useAddShoppingListItem } from "@/shopping-list/use-shopping-list-mutations";
import { lineAmountText } from "./line-amount";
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
}

interface Row {
  readonly line: RecipeIngredientDetail;
  readonly mocktail: MocktailLine | null;
}

export function IngredientList({
  ingredients,
  mocktail,
  onPick,
  unit,
  onUnitChange,
  versionMarks,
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
  const rows: readonly Row[] = mocktail
    ? mocktail.lines.map((line) => ({ line, mocktail: line }))
    : ingredients.map((line) => ({ line, mocktail: null }));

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
      {rows.map(({ line: ingredient, mocktail: mocktailLine }, index) => {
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
