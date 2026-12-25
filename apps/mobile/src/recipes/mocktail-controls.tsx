import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { AccessibilityInfo, StyleSheet, Switch, View } from "react-native";
import type { MocktailVersion } from "@bartendingapp/shared";

import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useMocktail } from "./mocktail-context";

// Make it a mocktail (spec 0076), matching web's mocktail-controls.tsx: the
// switch above the ingredient list (AC-1, AC-2), the result header (AC-7),
// and the note above the instructions (AC-11).

export interface MocktailSwitchProps {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  /** Spec 0097 AC-12: the party card names it "Serve as mocktail". Defaults to "Make it a mocktail". */
  label?: string;
  /** Spec 0097 AC-12: disabled while a save is pending. */
  disabled?: boolean;
}

/** A real switch with an accessible name and on/off state (AC-16). */
export function MocktailSwitch({
  enabled,
  onChange,
  label: labelOverride,
  disabled = false,
}: MocktailSwitchProps) {
  const { t } = useTranslation();
  const label = labelOverride ?? t("mocktail.switchLabel");

  return (
    <View style={styles.switchRow}>
      <Text variant="label" importantForAccessibility="no" accessibilityElementsHidden>
        {label}
      </Text>
      <Switch
        value={enabled}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={label}
        accessibilityRole="switch"
        accessibilityState={{ checked: enabled, disabled }}
      />
    </View>
  );
}

/** The header's lines for a version, so the screen and its announcement say the same thing. */
function headerLines(
  version: MocktailVersion,
  t: (key: string, options?: Record<string, string>) => string,
): readonly string[] {
  return version.fullyAlcoholFree
    ? [t("mocktail.mocktailVersion")]
    : [
        t("mocktail.lowerAlcoholVersion"),
        t("mocktail.stillContains", {
          names: version.remainingAlcoholic.map((line) => line.name).join(", "),
        }),
      ];
}

/**
 * "Mocktail version" only when every alcoholic line is swapped; otherwise
 * "Lower alcohol version" and what still has alcohol (AC-7). A change after
 * the screen opens is announced (AC-16); opening with `mocktail=1` is not.
 */
export function MocktailHeader({ version }: { version: MocktailVersion | null }) {
  const { t } = useTranslation();
  const lines = version === null ? [] : headerLines(version, t);
  const announcement = lines.join(". ");
  const previous = useRef(announcement);

  useEffect(() => {
    if (announcement !== previous.current && announcement !== "") {
      AccessibilityInfo.announceForAccessibility(announcement);
    }
    previous.current = announcement;
  }, [announcement]);

  if (lines.length === 0) {
    return null;
  }
  const [title, ...rest] = lines;
  return (
    <View style={styles.header}>
      <Text variant="subheading">{title}</Text>
      {rest.map((line) => (
        <Text key={line} variant="body">
          {line}
        </Text>
      ))}
    </View>
  );
}

/** Shows directly above the instructions only while the mocktail version is on (AC-11). */
export function MocktailInstructionsNote() {
  const { t } = useTranslation();
  if (!useMocktail()?.version) {
    return null;
  }
  return (
    <Text variant="bodySmall" muted>
      {t("mocktail.instructionsNote")}
    </Text>
  );
}

const styles = StyleSheet.create({
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.three,
  },
  header: {
    gap: Spacing.half,
  },
});
