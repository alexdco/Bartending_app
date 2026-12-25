import { NativeTabs } from "expo-router/unstable-native-tabs";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, Pressable, StyleSheet, Switch, useColorScheme, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Colors, LegacyColors, Radii, Spacing, panelBackground } from "@/constants/theme";
import { InverseSurface, useTheme, useThemeName } from "@/hooks/use-theme";
import { useSession } from "@/auth/use-session";
import { useProfile, useUpdateBartenderModeEnabled } from "@/auth/use-preferences";
import { useSignOut } from "@/auth/use-auth-mutations";
import { Text } from "@/components/text";
import { avatarSize, getInitials } from "@bartendingapp/shared";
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
  const { t } = useTranslation();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <View style={styles.menuAnchor}>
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

function HeaderBadge() {
  // The top bar is a dark panel in light (the forest nav); in dark it stays on
  // the page. The account menu opens in a modal, off the panel, so only the
  // avatar reads the inverse tokens.
  // The app draws edge to edge, so the bar clears the status bar itself;
  // otherwise the badge sits under it and taps go to the system (spec 0102 AC-2).
  const insets = useSafeAreaInsets();
  const headerStyle = [
    styles.header,
    {
      backgroundColor: panelBackground(useThemeName(), "nav") ?? undefined,
      paddingTop: insets.top + Spacing.two,
    },
  ];
  const router = useRouter();
  const { session, isLinked, isLoading } = useSession();
  const { data: profile } = useProfile();
  const signOut = useSignOut();
  const updateBartenderModeEnabled = useUpdateBartenderModeEnabled();
  const [menuVisible, setMenuVisible] = useState(false);
  const mocktailsOnly = useMocktailsOnly();

  // Mocktails only mode keeps the visitor a guest: no sign in, account menu,
  // or Bartender Mode toggle (spec 0063 AC-11, AC-12).
  if (isLoading || mocktailsOnly) {
    return <View style={headerStyle} />;
  }

  const initials = getInitials(profile?.displayName ?? null, session?.user.email ?? null);

  return (
    <View style={headerStyle}>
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
    </View>
  );
}

export default function AppTabs() {
  const scheme = useColorScheme();
  const colors = LegacyColors[scheme === "light" ? "light" : "dark"];
  const accent = Colors[scheme === "light" ? "light" : "dark"].accent;
  // Light: a forest tab bar with ivory labels and pale sage icons, the
  // selected tab on the emerald nav fill. Dark keeps the system tab bar on bg.
  const light = Colors.light;
  const tabBar =
    scheme === "light"
      ? {
          backgroundColor: light.surfaceNav,
          indicatorColor: light.inverseFill,
          labelStyle: {
            default: { color: light.inverseTextMuted },
            selected: { color: light.inverseText },
          },
          iconColor: { default: light.inverseAccent, selected: light.inverseText },
        }
      : {
          backgroundColor: colors.background,
          indicatorColor: accent,
          labelStyle: { selected: { color: accent } },
        };
  const { t } = useTranslation();

  return (
    <View style={styles.container}>
      <HeaderBadge />
      {/* Exactly six triggers, never more: Android's bottom bar crashes past 6
          (spec 0102). Any other destination goes on the root stack, not here,
          and never as a `hidden` tab (a hidden native tab can't be navigated to).
          backBehavior is the library default, written out for Android back (AC-5). */}
      <NativeTabs {...tabBar} backBehavior="initialRoute">
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Label>{t("nav.home")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require("@/assets/images/tabIcons/home.png")}
            renderingMode="template"
          />
        </NativeTabs.Trigger>

        {/* TODO: missing asset: a dedicated search tab icon; reusing explore.png as a placeholder per the engineer's call */}
        <NativeTabs.Trigger name="search">
          <NativeTabs.Trigger.Label>{t("nav.search")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require("@/assets/images/tabIcons/explore.png")}
            renderingMode="template"
          />
        </NativeTabs.Trigger>

        {/* TODO: missing asset: a dedicated pantry tab icon; reusing home.png as a placeholder per the engineer's call */}
        <NativeTabs.Trigger name="pantry">
          <NativeTabs.Trigger.Label>{t("nav.pantry")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require("@/assets/images/tabIcons/home.png")}
            renderingMode="template"
          />
        </NativeTabs.Trigger>

        {/* TODO: missing asset: a dedicated shopping list tab icon; reusing home.png as a placeholder per the engineer's call */}
        <NativeTabs.Trigger name="shopping-list">
          <NativeTabs.Trigger.Label>{t("nav.shoppingList")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require("@/assets/images/tabIcons/home.png")}
            renderingMode="template"
          />
        </NativeTabs.Trigger>

        {/* TODO: missing asset: a dedicated drink ideas tab icon; reusing explore.png as a placeholder per the engineer's call */}
        <NativeTabs.Trigger name="drink-ideas">
          <NativeTabs.Trigger.Label>{t("nav.drinkIdeas")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require("@/assets/images/tabIcons/explore.png")}
            renderingMode="template"
          />
        </NativeTabs.Trigger>

        {/* TODO: missing asset: a dedicated popular tab icon; reusing explore.png as a placeholder per the engineer's call */}
        <NativeTabs.Trigger name="popular">
          <NativeTabs.Trigger.Label>{t("nav.popular")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require("@/assets/images/tabIcons/explore.png")}
            renderingMode="template"
          />
        </NativeTabs.Trigger>
      </NativeTabs>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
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
    paddingTop: 56,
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
