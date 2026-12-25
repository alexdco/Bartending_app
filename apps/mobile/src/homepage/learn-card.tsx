import { useRouter } from "expo-router";
import { StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";

/**
 * The way into Learn. Learn is a hidden tab because Android's bottom bar
 * holds at most 6 tabs, so Home links to it instead.
 */
export function LearnCard() {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <Card style={styles.card}>
      <Text variant="heading" accessibilityRole="header">
        {t("home.learnTitle")}
      </Text>
      <Text variant="body" muted>
        {t("home.learnDescription")}
      </Text>
      <Button style={styles.action} onPress={() => router.push("/learn")}>
        {t("home.learnAction")}
      </Button>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: Spacing.four,
    alignItems: "flex-start",
    gap: Spacing.two,
  },
  action: {
    alignSelf: "flex-start",
  },
});
