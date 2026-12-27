import { Pressable, StyleSheet, Text, View } from "react-native";

import { Radii, Spacing, TypeScale } from "@/constants/theme";
import { useSelectedFill, useTheme } from "@/hooks/use-theme";

export interface SegmentedControlOption<Value extends string> {
  value: Value;
  label: string;
}

export interface SegmentedControlProps<Value extends string> {
  /** Accessible name of the radio group. */
  label: string;
  options: readonly SegmentedControlOption<Value>[];
  value: Value;
  onValueChange: (value: Value) => void;
  /** Fills the width, with every option the same size. */
  stretch?: boolean;
}

/**
 * A two or three way choice where exactly one option is always selected
 * (spec 0061 AC-2, AC-12): a radiogroup of radios, each at least 44 points.
 * Pressing the selected option again does nothing.
 */
export function SegmentedControl<Value extends string>({
  label,
  options,
  value,
  onValueChange,
  stretch = false,
}: SegmentedControlProps<Value>) {
  const theme = useTheme();
  const selectedFill = useSelectedFill();

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[
        styles.group,
        stretch && styles.stretch,
        { backgroundColor: theme.surfaceControl, borderColor: theme.border },
      ]}
    >
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked }}
            accessibilityLabel={option.label}
            onPress={() => {
              if (!checked) {
                onValueChange(option.value);
              }
            }}
            style={(state) => [
              styles.option,
              stretch && styles.stretchOption,
              {
                backgroundColor: checked ? selectedFill.background : "transparent",
                opacity: state.pressed && !checked ? 0.85 : 1,
              },
            ]}
          >
            <Text
              numberOfLines={stretch ? 2 : undefined}
              adjustsFontSizeToFit={stretch}
              style={[styles.label, { color: checked ? selectedFill.text : theme.text }]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    alignSelf: "flex-start",
    flexDirection: "row",
    borderRadius: Radii.full,
    borderWidth: 1,
    padding: Spacing.half,
  },
  stretch: {
    alignSelf: "stretch",
  },
  stretchOption: {
    flex: 1,
    paddingHorizontal: Spacing.one,
  },
  option: {
    minHeight: 44,
    minWidth: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: Radii.full,
    paddingHorizontal: Spacing.three,
  },
  label: {
    fontSize: TypeScale.label.size,
    lineHeight: TypeScale.label.size * TypeScale.label.lineHeight,
    fontWeight: "500",
    textAlign: "center",
  },
});
