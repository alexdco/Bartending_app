import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { ShelfScanMapping } from "@bartendingapp/shared";

import { Chip } from "@/components/chip";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useIngredientSearch } from "./use-ingredient-search";

const DEBOUNCE_MS = 300;

export interface ShelfScanUnmatchedRowProps {
  /** The label text the model read; the search starts from it. */
  readonly seen: string;
  readonly disabled: boolean;
  readonly onMap: (ingredient: ShelfScanMapping) => void;
}

/**
 * Spec 0074 AC-5: a bottle that matched nothing, with the pantry's ingredient
 * search prefilled with its label text. Picking a result maps the row; leaving
 * it alone skips the bottle.
 */
export function ShelfScanUnmatchedRow({ seen, disabled, onMap }: ShelfScanUnmatchedRowProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [inputValue, setInputValue] = useState(seen);
  const [query, setQuery] = useState(seen.trim());

  useEffect(() => {
    const timeout = setTimeout(() => setQuery(inputValue.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [inputValue]);

  const search = useIngredientSearch(query);
  const results = search.data ?? [];

  return (
    <View style={[styles.row, { borderColor: theme.border, backgroundColor: theme.surface }]}>
      <Text variant="body">{t("pantry.scan.notInCatalog", { label: seen })}</Text>
      <Input
        label={t("pantry.scan.unmatchedSearchLabel")}
        value={inputValue}
        onChangeText={setInputValue}
        editable={!disabled}
        autoCorrect={false}
      />
      {query !== "" &&
        (search.isPending ? (
          <Spinner label={t("pantry.scan.unmatchedSearchLabel")} />
        ) : results.length === 0 ? (
          <Text variant="bodySmall" muted accessibilityLiveRegion="polite">
            {t("pantry.scan.unmatchedNoResults")}
          </Text>
        ) : (
          <View style={styles.results}>
            {results.map((ingredient) => (
              <Chip
                key={ingredient.id}
                disabled={disabled}
                accessibilityRole="button"
                onSelectedChange={() =>
                  onMap({ ingredientId: ingredient.id, name: ingredient.name })
                }
              >
                {ingredient.name}
              </Chip>
            ))}
          </View>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: Spacing.two,
    borderWidth: 1,
    borderStyle: "dashed",
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  results: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.one,
  },
});
