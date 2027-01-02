// Spec 0114 AC-7: a slim banner on the recipe screen and Home while offline.
// Android reads it through the polite live region; iOS has no live regions,
// so the text is announced once when the banner appears.
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { AccessibilityInfo, Platform, StyleSheet, View } from "react-native";

import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useIsOnline } from "./online-status";

export function OfflineBanner() {
  const online = useIsOnline();
  if (online) return null;
  return <OfflineBannerContent />;
}

function OfflineBannerContent() {
  const { t } = useTranslation();
  const theme = useTheme();
  const message = t("offline.banner");

  useEffect(() => {
    if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(message);
  }, [message]);

  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        styles.banner,
        { backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle },
      ]}
    >
      <Text variant="bodySmall">{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
});
