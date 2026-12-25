import { useLocalSearchParams } from "expo-router";
import { parseVersionQuery } from "@bartendingapp/shared";
import { ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BackButton } from "@/components/back-button";
import { EmptyState } from "@/components/empty-state";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { StandaloneVersionScreen } from "@/recipe-versions/standalone-version-screen";
import { useTranslation } from "react-i18next";

// Spec 0083 AC-9: a version whose original is gone or hidden in this mode.
export default function StandaloneVersionRoute() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const versionId = parseVersionQuery(id);
  return versionId ? (
    <StandaloneVersionScreen id={versionId} />
  ) : (
    // A stack screen always carries its own back button (spec 0102 AC-3).
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackButton />
        <EmptyState title={t("recipeVersion.versionUnavailable")} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    gap: Spacing.four,
    padding: Spacing.four,
  },
});
