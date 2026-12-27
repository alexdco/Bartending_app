import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Chip } from "@/components/chip";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import type { OnlyMyGearSurface } from "@bartendingapp/shared";
import { useGearEditor, useUserGear } from "./use-gear";

/**
 * Spec 0075 AC-8: the "Only drinks I can make with my gear" chip on search
 * and drink ideas. Shown once tools are set (with tools null it would hide
 * nothing). Reads and writes the one stored only_my_gear, and works in
 * mocktails mode too (AC-15).
 */
export function GearFilterChip({
  surface,
  short = false,
}: {
  readonly surface: OnlyMyGearSurface;
  /** "My gear" on screen, for a row of chips; screen readers get the full label. */
  readonly short?: boolean;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { data: gear } = useUserGear();
  const editor = useGearEditor();

  if (gear === undefined || gear.tools === null) return null;

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <Chip
          accessibilityLabel={t("gear.onlyMyGear")}
          selected={gear.onlyMyGear}
          onSelectedChange={(selected) => editor.setOnlyMyGear(selected, surface)}
        >
          {short ? t("gear.title") : t("gear.onlyMyGear")}
        </Chip>
      </View>
      {editor.failed && (
        <Text
          variant="bodySmall"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={{ color: theme.danger }}
        >
          {t("gear.saveFailed")}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.one,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
});
