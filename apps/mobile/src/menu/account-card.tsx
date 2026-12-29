import { SymbolView } from "expo-symbols";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { getInitials } from "@bartendingapp/shared";

import { useProfile } from "@/auth/use-preferences";
import { useSession } from "@/auth/use-session";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

/**
 * The way to Account (spec 0108 AC-5), which holds sign in and sign out,
 * language, theme and Bartender Mode. Sits on the Menu panel, so it reads the
 * inverse tokens.
 */
export function AccountCard() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { session, isLinked } = useSession();
  const { data: profile } = useProfile();
  const title = isLinked ? t("menuTab.account") : t("account.signIn");
  const hint = isLinked ? t("menuTab.accountHint") : t("menuTab.guestHint");

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${title}, ${hint}`}
      onPress={() => router.push("/account")}
      style={(state) => [
        styles.card,
        {
          backgroundColor: theme.surfaceControl,
          borderColor: theme.borderSubtle,
          opacity: state.pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={[styles.avatar, { backgroundColor: theme.inverseAccent }]}>
        {isLinked ? (
          <Text variant="label" style={[styles.initials, { color: theme.surfaceNav }]}>
            {getInitials(profile?.displayName ?? null, session?.user.email ?? null)}
          </Text>
        ) : (
          <SymbolView
            name={{ ios: "person.fill", android: "person", web: "person" }}
            size={24}
            tintColor={theme.surfaceNav}
          />
        )}
      </View>
      <View style={styles.text}>
        <Text variant="body" style={styles.title}>
          {title}
        </Text>
        <Text variant="bodySmall" muted>
          {hint}
        </Text>
      </View>
      <SymbolView
        name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
        size={24}
        tintColor={theme.accentSoft}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
    marginHorizontal: Spacing.four,
    borderWidth: 1,
    borderRadius: Radii.large,
    padding: Spacing.three,
  },
  avatar: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: Radii.full,
  },
  initials: {
    fontWeight: "600",
  },
  text: {
    flex: 1,
    gap: Spacing.half,
  },
  title: {
    fontWeight: "600",
  },
});
