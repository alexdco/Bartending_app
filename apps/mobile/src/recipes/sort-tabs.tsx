import { Pressable, StyleSheet, Text, View } from "react-native";

import type { SegmentedControlProps } from "@/components/segmented-control";
import { Spacing, TypeScale } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

/**
 * The search sort as quiet underlined words (spec 0106 AC-7). Same contract as
 * SegmentedControl: a radiogroup where one option is always selected and
 * pressing it again does nothing (spec 0061 AC-2, AC-12).
 */
export function SortTabs<Value extends string>({
  label,
  options,
  value,
  onValueChange,
}: Omit<SegmentedControlProps<Value>, "stretch">) {
  const theme = useTheme();

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.group}>
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked }}
            accessibilityLabel={option.label}
            onPress={() => {
              if (!checked) onValueChange(option.value);
            }}
            style={styles.option}
          >
            <View style={[styles.underline, { borderColor: checked ? theme.text : "transparent" }]}>
              <Text style={[styles.label, { color: checked ? theme.text : theme.textMuted }]}>
                {option.label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.three,
  },
  option: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: "center",
    alignItems: "center",
  },
  underline: {
    borderBottomWidth: 2,
    paddingBottom: Spacing.half,
  },
  label: {
    fontSize: TypeScale.bodySmall.size,
    lineHeight: TypeScale.bodySmall.size * TypeScale.bodySmall.lineHeight,
    fontWeight: "600",
  },
});
