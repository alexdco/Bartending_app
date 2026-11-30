import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import {
  batchCountPluralValue,
  batchCountText,
  localizeDecimalText,
  type BatchCount,
  type BatchLine,
  type BatchResult,
} from "@bartendingapp/shared";

// A computed batch's lines, water line, and total. Shared by the recipe
// screen's batch panel and the party plan's drink cards (spec 0072 AC-6), so
// both read every batch the same way.

export function BatchResultLines({ result }: { result: BatchResult }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const locale = useActiveLocale();

  // A count reads with its plural word (i18next picks the suffix by count);
  // a plain count ("each") is the number alone. A dash or splash adds its
  // "≈" volume once it reaches 1/4 oz (spec 0054 AC-4). A range shows both
  // ends with the word once, chosen by the high end ("2–3 dashes", AC-5).
  const countText = (count: BatchCount) =>
    count.unit === "each"
      ? batchCountText(count, locale)
      : t(`batch.${count.unit}`, {
          count: batchCountPluralValue(count),
          value: batchCountText(count, locale),
        });

  const lineAmount = (line: BatchLine) => {
    // Stored measure text, with only its decimal separator localized (spec 0055 AC-4).
    if (line.state === "unscaled") {
      return line.measure === null ? null : localizeDecimalText(line.measure, locale);
    }
    if (line.count === null) return line.displayAmount;
    const count = countText(line.count);
    return line.approxAmount === null
      ? count
      : `${count} ${t("batch.approx", { amount: line.approxAmount })}`;
  };

  return (
    <View style={[styles.results, { borderTopColor: theme.border }]}>
      {result.lines.map((line) => {
        if (line.state === "excluded") {
          return null;
        }
        return (
          <View key={line.ingredientId} style={styles.row}>
            <Text variant="body" style={styles.name}>
              {line.name}
            </Text>
            <View style={styles.amountColumn}>
              <Text variant="body">{lineAmount(line)}</Text>
              {line.state === "unscaled" && (
                <Text variant="bodySmall" muted>
                  not scaled, adjust manually
                </Text>
              )}
              {line.state === "uncategorized" && (
                <Text variant="bodySmall" muted>
                  uncategorized
                </Text>
              )}
            </View>
          </View>
        );
      })}
      {result.waterLine && (
        <View style={styles.row}>
          <Text variant="body">Water</Text>
          <Text variant="body">{result.waterLine.displayAmount}</Text>
        </View>
      )}

      {result.nothingToDiluteNote && (
        <Text variant="bodySmall" muted>
          Nothing to dilute in this batch.
        </Text>
      )}

      {result.totalDisplayAmount !== null && (
        <View style={[styles.row, styles.totalRow, { borderTopColor: theme.border }]}>
          <Text variant="label">Total</Text>
          <Text variant="label">{result.totalDisplayAmount}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  results: {
    gap: Spacing.two,
    borderTopWidth: 1,
    paddingTop: Spacing.three,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  name: {
    flexShrink: 1,
  },
  amountColumn: {
    alignItems: "flex-end",
  },
  totalRow: {
    borderTopWidth: 1,
    paddingTop: Spacing.two,
  },
});
