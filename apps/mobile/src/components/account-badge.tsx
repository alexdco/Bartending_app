import { SymbolView } from "expo-symbols";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, Pressable, StyleSheet, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { avatarSize, getInitials } from "@bartendingapp/shared";

import { useSignOut } from "@/auth/use-auth-mutations";
import { useProfile, useUpdateBartenderModeEnabled } from "@/auth/use-preferences";
import { useSession } from "@/auth/use-session";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { InverseSurface, useTheme } from "@/hooks/use-theme";
import { useMocktailsOnly } from "@/mocktails/mocktails-context";

const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };

function AccountMenu({
  visible,
  onClose,
  onSignOut,
  bartenderModeEnabled,
  onToggleBartenderMode,
}: {
  visible: boolean;
  onClose: () => void;
  onSignOut: () => void;
  bartenderModeEnabled: boolean;
  onToggleBartenderMode: (enabled: boolean) => void;
}) {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <View style={[styles.menuAnchor, { paddingTop: insets.top + 56 }]}>
          <View
            style={[styles.menu, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Pressable
              accessibilityRole="button"
              style={styles.menuItem}
              onPress={() => {
                onClose();
                router.push("/account");
              }}
            >
              <Text variant="label" style={{ color: theme.text }}>
                {t("menu.account")}
              </Text>
            </Pressable>
            {/* Spec 0064 AC-21; the whole menu is absent in mocktails only mode (AC-20). */}
            <Pressable
              accessibilityRole="button"
              style={styles.menuItem}
              onPress={() => {
                onClose();
                router.push("/my-recipes/new");
              }}
            >
              <Text variant="label" style={{ color: theme.text }}>
                {t("menu.submitRecipe")}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={styles.menuItem}
              onPress={() => {
                onClose();
                router.push("/my-recipes");
              }}
            >
              <Text variant="label" style={{ color: theme.text }}>
                {t("menu.myRecipes")}
              </Text>
            </Pressable>
            {/* Service is a bar feature: only while Bartender Mode is on. The menu
                itself is absent in mocktails only mode (spec 0063 AC-11). */}
            {bartenderModeEnabled ? (
              <Pressable
                accessibilityRole="button"
                style={styles.menuItem}
                onPress={() => {
                  onClose();
                  router.push("/service");
                }}
              >
                <Text variant="label" style={{ color: theme.text }}>
                  {t("nav.service")}
                </Text>
              </Pressable>
            ) : null}
            <View style={[styles.menuItem, styles.menuToggleItem]}>
              <Text variant="label" style={{ color: theme.text }}>
                {t("menu.bartenderMode")}
              </Text>
              <Switch value={bartenderModeEnabled} onValueChange={onToggleBartenderMode} />
            </View>
            <Pressable
              accessibilityRole="button"
              style={styles.menuItem}
              onPress={() => {
                onClose();
                onSignOut();
              }}
            >
              <Text variant="label" style={{ color: theme.text }}>
                {t("menu.signOut")}
              </Text>
            </Pressable>
          </View>
        </View>
      </Pressable>
    </Modal>
  );
}

/** The account avatar, drawn with the top bar's tokens. */
function AccountBadgeIcon({ isLinked, initials }: { isLinked: boolean; initials: string }) {
  const theme = useTheme();
  return isLinked ? (
    <View
      style={[
        styles.badge,
        {
          width: avatarSize.mobile,
          height: avatarSize.mobile,
          backgroundColor: theme.accent,
        },
      ]}
    >
      <Text variant="label" style={{ color: theme.accentText }}>
        {initials}
      </Text>
    </View>
  ) : (
    <View
      style={[
        styles.badge,
        {
          width: avatarSize.mobile,
          height: avatarSize.mobile,
          backgroundColor: theme.surfaceSelected,
        },
      ]}
    >
      <SymbolView
        name={{ ios: "person.fill", android: "person", web: "person" }}
        size={16}
        tintColor={theme.textMuted}
      />
    </View>
  );
}

/**
 * The account avatar in a tab screen's top panel: the account menu when signed
 * in, the account screen for a guest. The menu opens in a modal, off the panel,
 * so only the avatar reads the inverse tokens. Render it outside any
 * InverseSurface.
 */
export function AccountBadge() {
  const router = useRouter();
  const { session, isLinked, isLoading } = useSession();
  const { data: profile } = useProfile();
  const signOut = useSignOut();
  const updateBartenderModeEnabled = useUpdateBartenderModeEnabled();
  const [menuVisible, setMenuVisible] = useState(false);
  const mocktailsOnly = useMocktailsOnly();

  // Mocktails only mode keeps the visitor a guest: no sign in, account menu,
  // or Bartender Mode toggle (spec 0063 AC-11, AC-12).
  if (isLoading || mocktailsOnly) return null;

  const initials = getInitials(profile?.displayName ?? null, session?.user.email ?? null);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isLinked ? "Account menu" : "Sign in"}
        hitSlop={HIT_SLOP}
        style={styles.badgeTouchTarget}
        onPress={() => (isLinked ? setMenuVisible(true) : router.push("/account"))}
      >
        <InverseSurface>
          <AccountBadgeIcon isLinked={isLinked} initials={initials} />
        </InverseSurface>
      </Pressable>
      {isLinked ? (
        <AccountMenu
          visible={menuVisible}
          onClose={() => setMenuVisible(false)}
          onSignOut={() => signOut.mutate()}
          bartenderModeEnabled={profile?.bartenderModeEnabled ?? true}
          onToggleBartenderMode={(enabled) => updateBartenderModeEnabled.mutate(enabled)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  badgeTouchTarget: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
  },
  overlay: {
    flex: 1,
  },
  menuAnchor: {
    alignItems: "flex-end",
    paddingRight: Spacing.three,
  },
  menu: {
    minWidth: 160,
    borderRadius: Radii.medium,
    borderWidth: 1,
    paddingVertical: Spacing.two,
  },
  menuItem: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  menuToggleItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
});
