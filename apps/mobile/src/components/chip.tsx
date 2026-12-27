import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text } from "react-native";

import { Radii, Spacing, TypeScale } from "@/constants/theme";
import { useSelectedFill, useTheme } from "@/hooks/use-theme";

export interface ChipProps {
  children: ReactNode;
  selected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
  disabled?: boolean;
  /** Only when the visible text is shorter than what the chip does. */
  accessibilityLabel?: string;
  /** "button" for single choice pickers (e.g. the Popular region picker, spec 0038 AC-13). */
  accessibilityRole?: "togglebutton" | "button";
}

export function Chip({
  children,
  selected = false,
  onSelectedChange,
  disabled,
  accessibilityLabel,
  accessibilityRole = "togglebutton",
}: ChipProps) {
  const theme = useTheme();
  const selectedFill = useSelectedFill();

  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={() => onSelectedChange?.(!selected)}
      style={(state) => [
        styles.base,
        {
          minHeight: 44,
          backgroundColor: selected ? selectedFill.background : theme.surfaceControl,
          borderColor: selected ? "transparent" : theme.border,
          opacity: disabled ? 0.5 : state.pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text style={[styles.label, { color: selected ? selectedFill.text : theme.text }]}>
        {children}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: Radii.full,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
  label: {
    fontSize: TypeScale.label.size,
    lineHeight: TypeScale.label.size * TypeScale.label.lineHeight,
    fontWeight: "500",
  },
});
