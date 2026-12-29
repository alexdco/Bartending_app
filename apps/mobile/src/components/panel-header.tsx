import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BackButton } from "@/components/back-button";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { InverseSurface, useTheme } from "@/hooks/use-theme";

const PANEL_RADIUS = 32;

/**
 * The forest panel at the top of a tab screen (spec 0106 AC-3). It runs under
 * the status bar and pads for it, since the app draws edge to edge. Children
 * sit on the dark panel, so they read the inverse tokens. `onBack` adds a back
 * button for a section inside a tab (spec 0108 AC-2).
 */
export function PanelHeader({
  title,
  onBack,
  children,
}: {
  readonly title: ReactNode;
  readonly onBack?: () => void;
  readonly children?: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.panel,
        { backgroundColor: theme.surfaceNav, paddingTop: insets.top + Spacing.two },
      ]}
    >
      <View style={[styles.titleRow, onBack && styles.titleRowBack]}>
        {onBack && (
          <InverseSurface>
            <BackButton onPress={onBack} />
          </InverseSurface>
        )}
        <View style={styles.title}>
          <InverseSurface>
            {typeof title === "string" ? (
              <Text variant="title" accessibilityRole="header" numberOfLines={2}>
                {title}
              </Text>
            ) : (
              title
            )}
          </InverseSurface>
        </View>
      </View>
      <InverseSurface>{children}</InverseSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: Spacing.three,
    paddingBottom: Spacing.four,
    borderBottomLeftRadius: PANEL_RADIUS,
    borderBottomRightRadius: PANEL_RADIUS,
  },
  titleRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
    paddingLeft: Spacing.four,
    paddingRight: Spacing.three,
  },
  titleRowBack: {
    gap: 0,
    paddingLeft: Spacing.two,
  },
  title: {
    flex: 1,
  },
});
