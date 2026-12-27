import type { RefObject } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { STARTER_KIT_BUDGETS, type StarterKitBudget } from "@bartendingapp/shared";

import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

/** Spec 0107 AC-6: the message key per choice. */
export const BUDGET_LABEL_KEYS = {
  any: "starterKit.budgetAny",
  mid: "starterKit.budgetMid",
  budget: "starterKit.budgetBudget",
} as const satisfies Record<StarterKitBudget, string>;

export type BudgetRadioRefs = RefObject<Partial<Record<StarterKitBudget, View | null>>>;

interface BudgetChoiceProps {
  readonly value: StarterKitBudget;
  readonly onChange: (budget: StarterKitBudget) => void;
  /** Lets the screen move focus to the checked option after a raise (AC-17). */
  readonly radioRefs: BudgetRadioRefs;
  readonly note: string;
}

/**
 * Spec 0107 AC-6, AC-8, AC-17: the "Price range" radio group and its note.
 * Stacked, one option per line, so long translated labels wrap instead of
 * overflowing a narrow phone.
 */
export function BudgetChoice({ value, onChange, radioRefs, note }: BudgetChoiceProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const label = t("starterKit.budgetLabel");

  return (
    <View style={styles.group}>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.options}>
        <Text variant="label" importantForAccessibility="no" accessibilityElementsHidden>
          {label}
        </Text>
        {STARTER_KIT_BUDGETS.map((option) => {
          const checked = option === value;
          return (
            <Pressable
              key={option}
              ref={(node) => {
                radioRefs.current[option] = node;
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              onPress={() => {
                if (!checked) {
                  onChange(option);
                }
              }}
              style={styles.row}
            >
              <View style={[styles.radio, { borderColor: checked ? theme.accent : theme.border }]}>
                {checked && <View style={[styles.radioDot, { backgroundColor: theme.accent }]} />}
              </View>
              <Text variant="body" style={styles.rowLabel}>
                {t(BUDGET_LABEL_KEYS[option])}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text variant="bodySmall" muted>
        {note}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: Spacing.one,
  },
  options: {
    gap: Spacing.one,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    minHeight: 44,
  },
  rowLabel: {
    flexShrink: 1,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
});
