import { useSyncExternalStore } from "react";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Text } from "@/components/text";
import { Radii, Spacing, TypeScale } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import {
  readTasteQuizCardDismissed,
  subscribeTasteQuizCardDismissed,
  writeTasteQuizCardDismissed,
} from "./taste-quiz-card-storage";
import { useTasteEventContext, useTasteProfileState } from "./use-taste-profile";
import { track } from "@/analytics/posthog-client";
import { buildTasteQuizCardDismissedEvent } from "@bartendingapp/shared";

/**
 * Spec 0081 AC-7: "Tell us what you like", only for a user confirmed to have
 * no profile who has not dismissed it on this device. Never while the
 * profile or the stored dismissal is loading, and never when either failed
 * to load the profile.
 */
export function TasteQuizCard() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { status } = useTasteProfileState();
  const eventContext = useTasteEventContext();
  const dismissed = useSyncExternalStore(
    subscribeTasteQuizCardDismissed,
    readTasteQuizCardDismissed,
  );

  // AC-22: one event per dismissal. The flag flips at once, so a second tap
  // landing before the card unmounts finds it set and sends nothing.
  const dismiss = () => {
    if (readTasteQuizCardDismissed() === true) return;
    writeTasteQuizCardDismissed();
    const event = buildTasteQuizCardDismissedEvent(eventContext);
    track(event.name, event.properties);
  };

  if (status !== "none" || dismissed !== false) {
    return null;
  }

  return (
    <Card style={styles.card}>
      <View style={styles.body}>
        <Text variant="heading" accessibilityRole="header">
          {t("tasteProfile.cardTitle")}
        </Text>
        <Text variant="body" muted>
          {t("tasteProfile.cardDescription")}
        </Text>
        <Button style={styles.action} onPress={() => router.push("/taste-profile")}>
          {t("tasteProfile.cardAction")}
        </Button>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("tasteProfile.cardDismiss")}
        hitSlop={8}
        onPress={dismiss}
        style={(state) => [styles.dismiss, { opacity: state.pressed ? 0.6 : 1 }]}
      >
        <Text style={[styles.dismissGlyph, { color: theme.textMuted }]} accessible={false}>
          ×
        </Text>
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: Spacing.four,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.three,
  },
  body: {
    flex: 1,
    alignItems: "flex-start",
    gap: Spacing.two,
  },
  action: {
    alignSelf: "flex-start",
  },
  dismiss: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: Radii.full,
  },
  dismissGlyph: {
    fontSize: TypeScale.heading.size,
    lineHeight: TypeScale.heading.size * TypeScale.heading.lineHeight,
  },
});
