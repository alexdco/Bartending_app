import { StyleSheet, Switch, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { Card } from "@/components/card";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useMyCreatorPage, useSetCreatorPageHidden } from "./use-creator-page";

/**
 * Spec 0110 AC-5, AC-7, AC-18 on mobile: the account screen's Creator page
 * section, shown only to someone with a creator page. One switch (on =
 * public), the status line, and a link to the page. A failed save reverts
 * the switch and says so under it (mobile has no toast).
 */
export function CreatorPageSection() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const mine = useMyCreatorPage();
  const save = useSetCreatorPageHidden();

  // AC-7: no section for someone without a page, and none while loading.
  if (mine.isPending || mine.data === null) return null;

  if (mine.isError) {
    return (
      <Card style={styles.card}>
        <Text variant="heading">{t("creators.sectionHeading")}</Text>
        <Text variant="bodySmall" muted>
          {t("creators.loadMineError")}
        </Text>
      </Card>
    );
  }

  const page = mine.data;
  const isPublic = !page.hidden;

  return (
    <Card style={styles.card}>
      <Text variant="heading">{t("creators.sectionHeading")}</Text>
      <View style={styles.row}>
        <Text variant="label" style={styles.label}>
          {t("creators.showSwitch")}
        </Text>
        <Switch
          value={isPublic}
          disabled={save.isPending}
          accessibilityLabel={t("creators.showSwitch")}
          onValueChange={(next) => save.mutate(!next)}
        />
      </View>
      <Text variant="bodySmall" muted accessibilityLiveRegion="polite">
        {t(`creators.status.${page.status}`)}
      </Text>
      {save.isError && (
        <Text variant="bodySmall" accessibilityRole="alert" style={{ color: theme.danger }}>
          {t("creators.saveError")}
        </Text>
      )}
      <Text
        variant="bodySmall"
        accessibilityRole="link"
        style={styles.link}
        onPress={() =>
          router.push({ pathname: "/creator/[publicId]", params: { publicId: page.publicId } })
        }
      >
        {t("creators.viewMyPage")}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  label: { flex: 1 },
  link: { textDecorationLine: "underline" },
});
