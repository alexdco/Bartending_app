import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";
import { formatNumber } from "@bartendingapp/shared";

import { Button } from "@/components/button";
import { useTabBarSpace } from "@/components/tab-bar-space";
import { Spacing } from "@/constants/theme";
import { useActiveLocale } from "@/i18n";
import type { MyBarSection, PantryTab } from "@/navigation/my-bar-section";
import { goToTab } from "@/navigation/go-to-tab";
import { usePantry } from "@/pantry/use-pantry";
import { usePartyPlans } from "@/party/use-party-plans";
import { useShoppingList } from "@/shopping-list/use-shopping-list";
import { BarRow } from "./bar-row";
import { MakeNowStrip } from "./make-now-strip";

const openSection = (section: MyBarSection, tab?: PantryTab) =>
  goToTab({ pathname: "/my-bar", params: { section, ...(tab ? { tab } : {}) } });

/**
 * Spec 0108 AC-1: everything about the home bar, one tap away. A count that is
 * loading or failed is left out; its row still opens.
 */
export function MyBarOverview() {
  const { t } = useTranslation();
  const router = useRouter();
  const locale = useActiveLocale();
  const tabBarSpace = useTabBarSpace();
  const pantry = usePantry();
  const shoppingList = useShoppingList();
  const partyPlans = usePartyPlans();

  const countText = (key: string, rows: readonly unknown[] | undefined) =>
    rows === undefined
      ? undefined
      : t(key, { count: rows.length, value: formatNumber(rows.length, locale, 0) });

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: tabBarSpace }]}>
      <MakeNowStrip enabled={(pantry.data ?? []).length > 0} />
      <View style={styles.rows}>
        <BarRow
          icon={{ ios: "cabinet", android: "shelves", web: "shelves" }}
          title={t("nav.pantry")}
          detail={countText("myBar.pantryCount", pantry.data)}
          onPress={() => openSection("pantry")}
          action={
            <Button
              accessibilityLabel={t("pantry.scan.buttonLabel")}
              onPress={() => router.push("/pantry-scan")}
              // Spec 0074 AC-1: waits for the pantry so the review can mark owned bottles.
              disabled={!pantry.isSuccess}
            >
              {t("myBar.scan")}
            </Button>
          }
        />
        <BarRow
          icon={{ ios: "lightbulb", android: "lightbulb", web: "lightbulb" }}
          title={t("nav.drinkIdeas")}
          detail={t("myBar.ideasHint")}
          onPress={() => openSection("ideas")}
        />
        <BarRow
          icon={{ ios: "checklist", android: "checklist", web: "checklist" }}
          title={t("nav.shoppingList")}
          detail={countText("myBar.shoppingCount", shoppingList.data)}
          onPress={() => openSection("shopping")}
        />
        <BarRow
          icon={{ ios: "party.popper", android: "celebration", web: "celebration" }}
          title={t("party.title")}
          detail={countText("myBar.partyCount", partyPlans.data)}
          onPress={() => router.push("/party")}
        />
        <BarRow
          icon={{ ios: "wrench.and.screwdriver", android: "blender", web: "blender" }}
          title={t("gear.title")}
          detail={t("myBar.gearHint")}
          onPress={() => openSection("pantry", "gear")}
        />
        <BarRow
          icon={{ ios: "sparkles", android: "auto_awesome", web: "auto_awesome" }}
          title={t("myBar.invent")}
          detail={t("myBar.inventHint")}
          onPress={() => openSection("invent")}
        />
        <BarRow
          icon={{ ios: "shippingbox", android: "package_2", web: "package_2" }}
          title={t("myBar.starterKit")}
          detail={t("myBar.starterKitHint")}
          onPress={() => router.push("/starter-kit")}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: Spacing.three,
    paddingTop: Spacing.three,
  },
  rows: {
    paddingHorizontal: Spacing.four,
  },
});
