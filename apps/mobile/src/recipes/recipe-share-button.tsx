import { Platform, Pressable, Share, StyleSheet } from "react-native";
import { SymbolView } from "expo-symbols";
import { useTranslation } from "react-i18next";
import {
  buildNativeSharePayload,
  buildRecipeSharedEvent,
  buildRecipeShareUrl,
  resolveMobileSiteUrl,
  type RecipeDetail,
} from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { useMocktail } from "./mocktail-context";

// Spec 0071 AC-5, AC-12: the Share icon on the recipe hero. Read with the
// literal expression, because Expo only inlines literal EXPO_PUBLIC_ references.
const SITE_URL = resolveMobileSiteUrl(process.env.EXPO_PUBLIC_SITE_URL);

export interface RecipeShareButtonProps {
  recipe: Pick<RecipeDetail, "id" | "name" | "baseName">;
}

/**
 * The share URL, plus `?mocktail=1` while the mocktail version is on (spec
 * 0076 AC-10). The canonical recipe URL never carries a query, and nothing
 * else on mobile depends on React Native's partial `URL` support, so a plain
 * suffix it is.
 */
function withMocktailQuery(url: string, mocktail: boolean): string {
  return mocktail ? `${url}${url.includes("?") ? "&" : "?"}mocktail=1` : url;
}

export function RecipeShareButton({ recipe }: RecipeShareButtonProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const locale = useActiveLocale();
  const mocktailOn = useMocktail()?.enabled ?? false;

  // AC-5: with no site URL there's nothing to link to, so no icon.
  if (SITE_URL === null) {
    return null;
  }
  const siteUrl = SITE_URL;

  const handleShare = async () => {
    // Spec 0076 AC-10: the mocktail version shares with `?mocktail=1`.
    const url = withMocktailQuery(buildRecipeShareUrl(siteUrl, locale, recipe), mocktailOn);
    try {
      const result = await Share.share(buildNativeSharePayload(Platform.OS, recipe.name, url));
      // iOS reports a dismissal; Android reports sharedAction on any close (spec 0071 Consequences).
      if (result.action === Share.sharedAction) {
        const platform = Platform.OS === "android" ? "android" : "ios";
        const event = buildRecipeSharedEvent({
          recipe_id: recipe.id,
          method: "native_sheet",
          platform,
        });
        track(event.name, event.properties);
      }
    } catch (error) {
      // No UI for a failed sheet. TODO: report to Sentry once it's installed (scope feature 14).
      console.warn("recipe share failed", error);
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("recipe.shareLabel", { name: recipe.name })}
      hitSlop={8}
      onPress={handleShare}
      style={(state) => [
        styles.base,
        { backgroundColor: theme.surface, opacity: state.pressed ? 0.85 : 1 },
      ]}
    >
      <SymbolView
        name={{ ios: "square.and.arrow.up", android: "share", web: "share" }}
        size={20}
        tintColor={theme.text}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
});
