import { Pressable, StyleSheet, Text as RNText, View } from "react-native";
import { useTranslation } from "react-i18next";
import { TASTE_STEPS, type TasteAxis, type TasteValue } from "@bartendingapp/shared";

import { Text } from "@/components/text";
import { Radii, Spacing, TypeScale } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

const STEP_KEYS = {
  [-2]: "tasteProfile.stepStronglyDislike",
  [-1]: "tasteProfile.stepDislike",
  0: "tasteProfile.stepNeutral",
  1: "tasteProfile.stepLike",
  2: "tasteProfile.stepStronglyLike",
} as const satisfies Readonly<Record<TasteValue, string>>;

export interface TasteScaleProps {
  axis: TasteAxis;
  value: TasteValue;
  onValueChange: (value: TasteValue) => void;
}

/**
 * Spec 0081 AC-1, AC-2: one taste, its single line description, and five
 * segmented steps. A radiogroup labelled by the taste name; each step is a
 * radio whose accessible name holds both the taste and the step ("Bitter,
 * strongly dislike"). Pressing the selected step again does nothing.
 */
export function TasteScale({ axis, value, onValueChange }: TasteScaleProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const name = t(`tasteProfile.taste.${axis}.name`);

  return (
    <View style={styles.container}>
      <View>
        <Text variant="label">{name}</Text>
        <Text variant="bodySmall" muted>
          {t(`tasteProfile.taste.${axis}.description`)}
        </Text>
      </View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={name}
        style={[styles.group, { backgroundColor: theme.surface, borderColor: theme.border }]}
      >
        {TASTE_STEPS.map((step) => {
          const checked = step === value;
          const stepLabel = t(STEP_KEYS[step]);
          return (
            <Pressable
              key={step}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              accessibilityLabel={t("tasteProfile.stepAccessibleName", {
                taste: name,
                step: stepLabel,
              })}
              onPress={() => {
                if (!checked) onValueChange(step);
              }}
              style={(state) => [
                styles.step,
                {
                  backgroundColor: checked ? theme.accent : "transparent",
                  opacity: state.pressed && !checked ? 0.85 : 1,
                },
              ]}
            >
              <RNText
                style={[styles.stepLabel, { color: checked ? theme.accentText : theme.text }]}
                numberOfLines={2}
              >
                {stepLabel}
              </RNText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.two,
  },
  group: {
    flexDirection: "row",
    gap: Spacing.half,
    borderRadius: Radii.medium,
    borderWidth: 1,
    padding: Spacing.half,
  },
  step: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: Radii.small,
    paddingHorizontal: Spacing.half,
    paddingVertical: Spacing.one,
  },
  stepLabel: {
    fontSize: TypeScale.bodySmall.size,
    lineHeight: TypeScale.bodySmall.size * TypeScale.bodySmall.lineHeight,
    textAlign: "center",
  },
});
