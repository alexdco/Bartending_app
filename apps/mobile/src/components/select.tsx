import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { SymbolView } from "expo-symbols";

import { Radii, Spacing, TypeScale } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

export interface SelectOption<Value extends string> {
  value: Value;
  label: string;
}

export interface SelectProps<Value extends string> {
  /** Accessible name of the field and the heading of the open list. */
  label: string;
  options: readonly SelectOption<Value>[];
  value: Value;
  onValueChange: (value: Value) => void;
  testID?: string;
}

/**
 * A dropdown: a field showing the current choice that opens a modal list of
 * every option. Picking the current option again just closes the list.
 */
export function Select<Value extends string>({
  label,
  options,
  value,
  onValueChange,
  testID,
}: SelectProps<Value>) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value);

  const pick = (next: Value) => {
    setOpen(false);
    if (next !== value) {
      onValueChange(next);
    }
  };

  return (
    <>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: current?.label }}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        style={(state) => [
          styles.field,
          {
            backgroundColor: theme.surfaceControl,
            borderColor: theme.border,
            opacity: state.pressed ? 0.85 : 1,
          },
        ]}
      >
        <Text style={[styles.fieldText, { color: theme.text }]} numberOfLines={1}>
          {current?.label ?? ""}
        </Text>
        <SymbolView
          name={{ ios: "chevron.down", android: "expand_more", web: "expand_more" }}
          size={18}
          tintColor={theme.textMuted}
        />
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
        supportedOrientations={["portrait", "landscape"]}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setOpen(false)}
          accessibilityLabel={label}
        >
          <Pressable
            style={[styles.sheet, { backgroundColor: theme.surface, borderColor: theme.border }]}
            accessibilityViewIsModal
            // Swallow taps on the sheet so they do not close it via the backdrop.
            onPress={() => undefined}
          >
            <Text
              accessibilityRole="header"
              style={[styles.heading, { color: theme.text, borderBottomColor: theme.border }]}
            >
              {label}
            </Text>
            <ScrollView accessibilityRole="radiogroup">
              {options.map((option) => {
                const checked = option.value === value;
                return (
                  <Pressable
                    key={option.value}
                    testID={testID ? `${testID}-option-${option.value}` : undefined}
                    accessibilityRole="radio"
                    accessibilityState={{ checked }}
                    accessibilityLabel={option.label}
                    onPress={() => pick(option.value)}
                    style={(state) => [styles.option, { opacity: state.pressed ? 0.7 : 1 }]}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        { color: checked ? theme.accent : theme.text },
                        checked && styles.optionTextChecked,
                      ]}
                    >
                      {option.label}
                    </Text>
                    {checked && (
                      <SymbolView
                        name={{ ios: "checkmark", android: "check", web: "check" }}
                        size={18}
                        tintColor={theme.accent}
                      />
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
    borderRadius: Radii.small,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  fieldText: {
    flex: 1,
    fontSize: TypeScale.body.size,
  },
  backdrop: {
    flex: 1,
    justifyContent: "center",
    padding: Spacing.four,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
  },
  sheet: {
    maxHeight: "80%",
    borderWidth: 1,
    borderRadius: Radii.medium,
    overflow: "hidden",
  },
  heading: {
    fontSize: TypeScale.label.size,
    lineHeight: TypeScale.label.size * TypeScale.label.lineHeight,
    fontWeight: "600",
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  option: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.four,
  },
  optionText: {
    fontSize: TypeScale.body.size,
  },
  optionTextChecked: {
    fontWeight: "600",
  },
});
