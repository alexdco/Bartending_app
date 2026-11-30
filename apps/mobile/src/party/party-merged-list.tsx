import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { isAsNeededOnly, type BatchUnit, type MergedLine } from "@bartendingapp/shared";

import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useQuantityText } from "./use-quantity-text";

// The plan's merged shopping list (spec 0072 AC-8, AC-9): one line per
// ingredient with its bottles, total, and counts, the drinks that use it, a
// pantry tag, and a tick that decides what Send adds. Ticks are screen state
// owned by the plan screen.

export interface PartyMergedListProps {
  lines: readonly MergedLine[];
  unit: BatchUnit;
  ticks: ReadonlyMap<string, boolean>;
  pantryIds: ReadonlySet<string>;
  onToggle: (ingredientId: string, ticked: boolean) => void;
}

export function PartyMergedList({ lines, unit, ticks, pantryIds, onToggle }: PartyMergedListProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const quantity = useQuantityText();

  return (
    <View style={styles.list}>
      {lines.map((line) => {
        const ticked = ticks.get(line.ingredientId) === true;
        const pieces = quantity.mergedLine(line, unit);
        const amount = isAsNeededOnly(line)
          ? t("party.asNeeded")
          : [...pieces, ...(line.asNeeded ? [t("party.plusAsNeeded")] : [])].join(" · ");
        const inPantry = pantryIds.has(line.ingredientId);
        return (
          <Pressable
            key={line.ingredientId}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: ticked }}
            accessibilityLabel={[
              line.name,
              amount,
              ...(inPantry ? [t("party.inPantry")] : []),
            ].join(", ")}
            onPress={() => onToggle(line.ingredientId, !ticked)}
            style={[styles.row, { borderColor: theme.border, backgroundColor: theme.surface }]}
          >
            <View
              style={[
                styles.box,
                {
                  borderColor: ticked ? theme.accent : theme.border,
                  backgroundColor: ticked ? theme.accent : "transparent",
                },
              ]}
            >
              {ticked && (
                <Text variant="label" style={{ color: theme.accentText }}>
                  ✓
                </Text>
              )}
            </View>
            <View style={styles.body}>
              <Text variant="body">{line.name}</Text>
              <Text variant="label">{amount}</Text>
              <Text variant="bodySmall" muted>
                {line.drinkNames.join(", ")}
              </Text>
              {inPantry && (
                <Text variant="bodySmall" style={{ color: theme.accent }}>
                  {t("party.inPantry")}
                </Text>
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: Spacing.one,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.three,
    borderWidth: 1,
    borderRadius: Radii.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    minHeight: 44,
  },
  box: {
    width: 24,
    height: 24,
    borderWidth: 2,
    borderRadius: Radii.small,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  body: {
    flex: 1,
    gap: 2,
  },
});
