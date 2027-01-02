// Spec 0114 AC-10: offline, a recipe with no saved copy in any locale gets
// this state, never a spinner, with a way to the recipes that are saved.
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { dismissToTab } from "@/navigation/go-to-tab";
import { OfflineBanner } from "./offline-banner";

export function OfflineNotAvailable() {
  const { t } = useTranslation();
  return (
    <View style={styles.container}>
      <OfflineBanner />
      <View style={styles.centered}>
        <EmptyState
          title={t("offline.notAvailableTitle")}
          description={t("offline.notAvailableBody")}
          action={<Button onPress={() => dismissToTab("/")}>{t("offline.openSaved")}</Button>}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
