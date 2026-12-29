import type { ReactNode } from "react";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, View } from "react-native";

import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

export interface BarRowProps {
  readonly icon: SymbolViewProps["name"];
  readonly title: string;
  /** The live count or a short hint under the title; left out while loading. */
  readonly detail?: string;
  readonly onPress: () => void;
  /** A second control beside the row, in place of the chevron. */
  readonly action?: ReactNode;
}

/** One row of the My bar overview (spec 0108 AC-1). */
export function BarRow({ icon, title, detail, onPress, action }: BarRowProps) {
  const theme = useTheme();
  return (
    <View style={[styles.row, { borderColor: theme.borderSubtle }]}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={detail === undefined ? title : `${title}, ${detail}`}
        onPress={onPress}
        style={(state) => [styles.link, { opacity: state.pressed ? 0.7 : 1 }]}
      >
        <View style={[styles.icon, { backgroundColor: theme.surfaceSelected }]}>
          <SymbolView name={icon} size={24} tintColor={theme.accentSoft} />
        </View>
        <View style={styles.text}>
          <Text variant="subheading">{title}</Text>
          {detail !== undefined && (
            <Text variant="bodySmall" muted>
              {detail}
            </Text>
          )}
        </View>
        {action === undefined && (
          <SymbolView
            name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
            size={24}
            tintColor={theme.accentSoft}
          />
        )}
      </Pressable>
      {action}
    </View>
  );
}

const ICON_SIZE = 44;

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
    borderBottomWidth: 1,
  },
  link: {
    flex: 1,
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
    paddingVertical: Spacing.two,
  },
  icon: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    alignItems: "center",
    justifyContent: "center",
    borderTopLeftRadius: ICON_SIZE / 2,
    borderTopRightRadius: ICON_SIZE / 2,
    borderBottomLeftRadius: Radii.small,
    borderBottomRightRadius: Radii.small,
  },
  text: {
    flex: 1,
    gap: Spacing.half,
  },
});
