import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import type { BatchLine, BatchResult } from "@bartendingapp/shared";
import { batchLineAmount } from "./batch-line-text";

// A computed batch's lines, water line, and total. Shared by the recipe
// screen's batch panel, the party plan's drink cards (spec 0072 AC-6), and
// the standalone batch calculator (spec 0113 AC-7), so all read every batch
// the same way. Its text is in i18next (spec 0113 AC-13).

export function BatchResultLines({ result }: { result: BatchResult }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const locale = useActiveLocale();

  const lineAmount = (line: BatchLine) => batchLineAmount(line, t, locale);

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
                  {t("batch.notScaled")}
                </Text>
              )}
              {line.state === "uncategorized" && (
                <Text variant="bodySmall" muted>
                  {t("batch.uncategorized")}
                </Text>
              )}
            </View>
          </View>
        );
      })}
      {result.waterLine && (
        <View style={styles.row}>
          <Text variant="body">{t("batch.water")}</Text>
          <Text variant="body">{result.waterLine.displayAmount}</Text>
        </View>
      )}

      {result.nothingToDiluteNote && (
        <Text variant="bodySmall" muted>
          {t("batch.nothingToDiluteNote")}
        </Text>
      )}

      {result.totalDisplayAmount !== null && (
        <View style={[styles.row, styles.totalRow, { borderTopColor: theme.border }]}>
          <Text variant="label">{t("batch.total")}</Text>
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
