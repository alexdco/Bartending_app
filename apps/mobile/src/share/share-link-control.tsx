import { useState } from "react";
import { useRouter } from "expo-router";
import { Alert, Platform, Pressable, Share, StyleSheet, Switch, View } from "react-native";
import { buildNativeSharePayload, resolveMobileSiteUrl } from "@bartendingapp/shared";

import { useSession } from "@/auth/use-session";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

// The owner's "Share link" switch, Reset link, and Share (the native sheet
// with the web URL), for anything with a read only link: collections (spec
// 0073 AC-7) and party plans (spec 0089 AC-1). Strings, the current token,
// the URL, and the sharing change are passed in. Guests see a sign in prompt
// instead; the database rejects a guest anyway (sign_in_required), and that
// reply shows the same prompt. The Share action is hidden when the site URL
// is unset (spec 0071 AC-5). Read with the literal expression, because Expo
// only inlines literal EXPO_PUBLIC_ references.
const SITE_URL = resolveMobileSiteUrl(process.env.EXPO_PUBLIC_SITE_URL);

export type ShareLinkAction = "enable" | "disable" | "reset";

/** Any explicit sharing result: collections and party plans both fit. */
export interface ShareLinkChangeResult {
  readonly ok: boolean;
  readonly error?: string;
}

export interface ShareLinkMessages {
  readonly shareLink: string;
  readonly share: string;
  readonly resetLink: string;
  readonly confirmUnshare: string;
  readonly confirmReset: string;
  readonly turnOff: string;
  readonly cancel: string;
  readonly sharingFailed: string;
  readonly signInToShare: string;
}

export interface ShareLinkControlProps {
  /** The title handed to the native share sheet. */
  readonly title: string;
  readonly shareToken: string | null;
  /** Builds the web URL from the site origin and the token. */
  readonly buildUrl: (siteUrl: string, token: string) => string;
  readonly change: (action: ShareLinkAction) => Promise<ShareLinkChangeResult>;
  readonly saving: boolean;
  readonly messages: ShareLinkMessages;
}

export function ShareLinkControl({
  title,
  shareToken,
  buildUrl,
  change,
  saving,
  messages,
}: ShareLinkControlProps) {
  const theme = useTheme();
  const router = useRouter();
  const { isLinked, isLoading } = useSession();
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
            {messages.signInToShare}
          </Text>
        </Pressable>
      </Card>
    );
  }

  const isOn = pendingOn ?? shareToken !== null;

  const run = async (action: ShareLinkAction) => {
    setFailed(false);
    setPendingOn(action !== "disable");
    try {
      const result = await change(action);
      if (!result.ok) {
        if (result.error === "sign_in_required") {
          setSignInRequired(true);
        } else {
          setFailed(true);
        }
      }
    } catch (cause) {
      console.error("Sharing change failed", cause);
      setFailed(true);
    } finally {
      // Back to the cached token: the new one on success, the old one on failure.
      setPendingOn(null);
    }
  };

  const handleSwitch = (next: boolean) => {
    if (next) {
      void run("enable");
      return;
    }
    Alert.alert(messages.shareLink, messages.confirmUnshare, [
      { text: messages.cancel, style: "cancel" },
      { text: messages.turnOff, style: "destructive", onPress: () => void run("disable") },
    ]);
  };

  const handleReset = () => {
    Alert.alert(messages.resetLink, messages.confirmReset, [
      { text: messages.cancel, style: "cancel" },
      { text: messages.resetLink, style: "destructive", onPress: () => void run("reset") },
    ]);
  };

  const url = shareToken === null || SITE_URL === null ? null : buildUrl(SITE_URL, shareToken);

  const handleShare = async (link: string) => {
    try {
      await Share.share(buildNativeSharePayload(Platform.OS, title, link));
    } catch (error) {
      // No UI for a failed sheet, like the recipe Share (spec 0071).
      console.warn("share link failed", error);
    }
  };

  return (
    <Card style={styles.card}>
      <View style={styles.switchRow}>
        <Text variant="label">{messages.shareLink}</Text>
        <Switch
          value={isOn}
          disabled={saving}
          onValueChange={handleSwitch}
          accessibilityLabel={messages.shareLink}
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
              <Button onPress={() => void handleShare(url)}>{messages.share}</Button>
            )}
            <Button variant="secondary" disabled={saving} onPress={handleReset}>
              {messages.resetLink}
            </Button>
          </View>
        </View>
      )}

      {failed && (
        <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
          {messages.sharingFailed}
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
