import { useEffect, useRef, useState } from "react";
import { SymbolView } from "expo-symbols";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import {
  BATCH_CALCULATOR_NAME_MAX_LENGTH,
  RECOGNIZED_UNITS,
  customIngredientTypes,
  hasAmountError,
  isIngredientCategory,
  type BatchCalculatorRow as Row,
  type BatchCalculatorRowChange,
  type IngredientSearchResult,
  type RecognizedUnit,
} from "@bartendingapp/shared";

import { Input } from "@/components/input";
import { Select } from "@/components/select";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useIngredientSearch } from "@/pantry/use-ingredient-search";

// One calculator row (spec 0113 AC-3, AC-4, AC-5, AC-8, AC-11): a name field
// that searches the catalog, an amount, a measure from the 23 database
// units, and, for a custom row, an optional type.

const SEARCH_DEBOUNCE_MS = 250;
const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };
// AC-5: "/" and "-" must be typeable; iOS's numbers and punctuation pad has
// both, Android's default keyboard does.
const AMOUNT_KEYBOARD = Platform.select({
  ios: "numbers-and-punctuation",
  default: "default",
} as const);
const NO_TYPE = "none";

export interface BatchCalculatorRowProps {
  row: Row;
  /** 1 based, for labels like "Remove ingredient 2". */
  number: number;
  mocktailsOnly: boolean;
  /** Left out of the result in mocktails only mode (AC-11). */
  mocktailBlocked: boolean;
  onChange: (change: BatchCalculatorRowChange) => void;
  onNameChange: (name: string) => void;
  onPick: (ingredient: IngredientSearchResult) => void;
  onNameCommit: () => void;
  onRemove: () => void;
}

export function BatchCalculatorRow({
  row,
  number,
  mocktailsOnly,
  mocktailBlocked,
  onChange,
  onNameChange,
  onPick,
  onNameCommit,
  onRemove,
}: BatchCalculatorRowProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const [query, setQuery] = useState("");
  // A tap on a suggestion wins over the blur it can cause (AC-3).
  const picking = useRef(false);

  const searchText = focused && row.ingredientId === null ? row.name.trim() : "";
  useEffect(() => {
    const timeout = setTimeout(() => setQuery(searchText), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [searchText]);
  const activeQuery = searchText === "" ? "" : query;
  const search = useIngredientSearch(activeQuery, { includeStaples: true });
  const results = search.data ?? [];

  const types = customIngredientTypes(mocktailsOnly);
  // A restored alcoholic type stays listed so the row note makes sense.
  const typeOptions = [
    { value: NO_TYPE, label: t("batchCalculator.typeNone") },
    ...[
      ...types,
      ...(row.customCategory !== null && !types.includes(row.customCategory)
        ? [row.customCategory]
        : []),
    ].map((type) => ({ value: type, label: t(`batchCalculator.types.${type}`) })),
  ];
  const displayName = row.name.trim();

  return (
    <View style={[styles.row, { borderColor: theme.borderSubtle, backgroundColor: theme.surface }]}>
      <View style={styles.nameLine}>
        <View style={styles.flex}>
          <Input
            label={t("batchCalculator.nameLabel")}
            placeholder={t("batchCalculator.namePlaceholder")}
            value={row.name}
            maxLength={BATCH_CALCULATOR_NAME_MAX_LENGTH}
            autoCorrect={false}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              if (picking.current) return;
              setFocused(false);
              onNameCommit();
            }}
            onChangeText={onNameChange}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            displayName === ""
              ? t("batchCalculator.removeEmptyRow", { number })
              : t("batchCalculator.removeRow", { name: displayName })
          }
          hitSlop={HIT_SLOP}
          onPress={onRemove}
          style={styles.remove}
        >
          <SymbolView
            name={{ ios: "xmark", android: "close", web: "close" }}
            size={20}
            tintColor={theme.textMuted}
          />
        </Pressable>
      </View>

      {activeQuery !== "" && (
        <View
          style={[
            styles.results,
            { borderColor: theme.borderSubtle, backgroundColor: theme.surfaceElevated },
          ]}
        >
          {search.isPending ? (
            <Spinner label={t("batchCalculator.searching")} />
          ) : results.length === 0 ? (
            <Text variant="bodySmall" muted accessibilityLiveRegion="polite">
              {t("batchCalculator.noMatches")}
            </Text>
          ) : (
            results.map((ingredient) => (
              <Pressable
                key={ingredient.id}
                accessibilityRole="button"
                onPressIn={() => {
                  picking.current = true;
                }}
                onPress={() => {
                  onPick(ingredient);
                  picking.current = false;
                  setFocused(false);
                }}
                onPressOut={() => {
                  // A drag off the suggestion cancels the pick.
                  setTimeout(() => {
                    picking.current = false;
                  }, 0);
                }}
                style={(state) => [styles.result, { opacity: state.pressed ? 0.6 : 1 }]}
              >
                <Text variant="body">{ingredient.name}</Text>
              </Pressable>
            ))
          )}
        </View>
      )}

      <View style={styles.amountLine}>
        <View style={styles.flex}>
          <Input
            label={t("batchCalculator.amountLabel")}
            placeholder={t("batchCalculator.amountPlaceholder")}
            keyboardType={AMOUNT_KEYBOARD}
            autoCorrect={false}
            value={row.amount}
            onChangeText={(amount) => onChange({ amount })}
            error={hasAmountError(row) ? t("batchCalculator.amountError") : undefined}
          />
        </View>
        <View style={[styles.flex, styles.labeled]}>
          <Text variant="label">{t("batchCalculator.measureLabel")}</Text>
          <Select
            label={t("batchCalculator.measureLabel")}
            value={row.unit}
            options={RECOGNIZED_UNITS.map((unit) => ({
              value: unit,
              label: t(`batchCalculator.units.${unit}`),
            }))}
            onValueChange={(unit: RecognizedUnit) => onChange({ unit })}
          />
        </View>
      </View>

      {row.ingredientId === null ? (
        <View style={styles.labeled}>
          <Text variant="label">{t("batchCalculator.typeLabel")}</Text>
          <Select
            label={t("batchCalculator.typeLabel")}
            value={row.customCategory ?? NO_TYPE}
            options={typeOptions}
            onValueChange={(value: string) =>
              onChange({ customCategory: isIngredientCategory(value) ? value : null })
            }
          />
        </View>
      ) : (
        <View style={[styles.badge, { backgroundColor: theme.surfaceSelected }]}>
          <Text variant="bodySmall" muted>
            {t("batchCalculator.catalogBadge")}
          </Text>
        </View>
      )}

      {mocktailBlocked && (
        <Text variant="bodySmall" style={{ color: theme.danger }}>
          {t("batchCalculator.mocktailRowNote")}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radii.medium,
    padding: Spacing.three,
  },
  nameLine: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: Spacing.two,
  },
  amountLine: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.two,
  },
  flex: {
    flex: 1,
  },
  labeled: {
    gap: Spacing.one,
  },
  remove: {
    minHeight: 44,
    minWidth: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  results: {
    borderWidth: 1,
    borderRadius: Radii.medium,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
  },
  result: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: Spacing.one,
  },
  badge: {
    alignSelf: "flex-start",
    borderRadius: Radii.full,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
  },
});
