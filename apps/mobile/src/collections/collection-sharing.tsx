import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { Alert, Platform, Pressable, Share, StyleSheet, Switch, View } from "react-native";
import {
  buildCollectionShareUrl,
  buildNativeSharePayload,
  resolveMobileSiteUrl,
  type SharingAction,
} from "@bartendingapp/shared";

import { useSession } from "@/auth/use-session";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { useSetCollectionSharing } from "./use-collections";

// Spec 0073 AC-7: the owner's "Share link" switch, Reset link, and Share
// (the native sheet with the web URL). Guests see a sign in prompt instead;
// the database rejects a guest anyway (sign_in_required), and that reply
// shows the same prompt. Read with the literal expression, because Expo only
// inlines literal EXPO_PUBLIC_ references (spec 0071 AC-5).
const SITE_URL = resolveMobileSiteUrl(process.env.EXPO_PUBLIC_SITE_URL);

export interface CollectionSharingProps {
  id: string;
  name: string;
  shareToken: string | null;
}

export function CollectionSharing({ id, name, shareToken }: CollectionSharingProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  // AC-7: the link carries the sharer's current locale.
  const locale = useActiveLocale();
  const { isLinked, isLoading } = useSession();
  const sharing = useSetCollectionSharing(id);
  const [pendingOn, setPendingOn] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [signInRequired, setSignInRequired] = useState(false);

  if (isLoading) {
    return null;
  }

  if (!isLinked || signInRequired) {
    return (
      <Card>
        <Pressable accessibilityRole="link" onPress={() => router.push("/account")}>
          <Text variant="bodySmall" style={styles.link}>
            {t("saved.signInToShare")}
          </Text>
        </Pressable>
      </Card>
    );
  }

  const saving = sharing.isPending;
  const isOn = pendingOn ?? shareToken !== null;

  const change = async (action: SharingAction) => {
    setFailed(false);
    setPendingOn(action !== "disable");
    try {
      const result = await sharing.mutateAsync(action);
      if (!result.ok) {
        if (result.error === "sign_in_required") {
          setSignInRequired(true);
        } else {
          setFailed(true);
        }
      }
    } catch (cause) {
      console.error("Collection sharing change failed", cause);
      setFailed(true);
    } finally {
      // Back to the cached token: the new one on success, the old one on failure.
      setPendingOn(null);
    }
  };

  const handleSwitch = (next: boolean) => {
    if (next) {
      void change("enable");
      return;
    }
    Alert.alert(t("saved.shareLink"), t("saved.confirmUnshare"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("saved.turnOff"), style: "destructive", onPress: () => void change("disable") },
    ]);
  };

  const handleReset = () => {
    Alert.alert(t("saved.resetLink"), t("saved.confirmReset"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("saved.resetLink"), style: "destructive", onPress: () => void change("reset") },
    ]);
  };

  const url =
    shareToken === null || SITE_URL === null
      ? null
      : buildCollectionShareUrl(SITE_URL, locale, shareToken);

  const handleShare = async (link: string) => {
    try {
      await Share.share(buildNativeSharePayload(Platform.OS, name, link));
    } catch (error) {
      // No UI for a failed sheet, like the recipe Share (spec 0071).
      console.warn("collection share failed", error);
    }
  };

  return (
    <Card style={styles.card}>
      <View style={styles.switchRow}>
        <Text variant="label">{t("saved.shareLink")}</Text>
        <Switch
          value={isOn}
          disabled={saving}
          onValueChange={handleSwitch}
          accessibilityLabel={t("saved.shareLink")}
          accessibilityRole="switch"
          accessibilityState={{ checked: isOn, disabled: saving }}
        />
      </View>

      {isOn && shareToken !== null && (
        <View style={styles.shared}>
          {url !== null && (
            <Text variant="bodySmall" muted selectable>
              {url}
            </Text>
          )}
          <View style={styles.actions}>
            {url !== null && (
              <Button onPress={() => void handleShare(url)}>{t("saved.share")}</Button>
            )}
            <Button variant="secondary" disabled={saving} onPress={handleReset}>
              {t("saved.resetLink")}
            </Button>
          </View>
        </View>
      )}

      {failed && (
        <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
          {t("saved.sharingFailed")}
        </Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.three,
  },
  shared: {
    gap: Spacing.two,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  link: {
    textDecorationLine: "underline",
  },
});
