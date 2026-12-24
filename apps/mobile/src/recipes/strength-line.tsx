import { useMemo, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  buildStrengthInfoOpenedEvent,
  DEFAULT_PART_SIZE,
  estimateStrength,
  formatNumber,
  formatStrength,
  strengthInfo,
  type RecipeDetail,
  type StrengthWords,
} from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { useRecipeVersionSelection } from "@/recipe-versions/recipe-version-context";
import { useMocktail } from "./mocktail-context";

export interface StrengthLineProps {
  recipe: Pick<RecipeDetail, "id" | "ingredients" | "method" | "credit">;
}

/**
 * The recipe header's strength estimate and its inline info panel (spec 0078
 * AC-1, AC-4 to AC-6). Catalog and admin recipes only, hidden while the
 * mocktail view is on. The estimate, every rounding, and which notes the
 * panel shows come from the shared estimator. The header keys this by recipe
 * id, so the panel closes again when the recipe changes.
 */
export function StrengthLine({ recipe }: StrengthLineProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const mocktail = useMocktail();
  const [open, setOpen] = useState(false);
  // Spec 0083 AC-7: a selected version's lines.
  const versionLines = useRecipeVersionSelection()?.selectedLines ?? null;
  const ingredients = versionLines ?? recipe.ingredients;

  const estimate = useMemo(
    () => estimateStrength(ingredients, recipe.method, locale),
    [ingredients, recipe.method, locale],
  );
  const words = useMemo<StrengthWords>(
    () => ({
      under: (value) => t("recipe.strength.under", { value }),
      range: (low, high) => t("recipe.strength.range", { low, high }),
      percent: (value) => t("recipe.strength.percent", { value }),
    }),
    [t],
  );

  if (recipe.credit !== null || mocktail?.enabled === true || estimate.state === "none") {
    return null;
  }

  const display = formatStrength(estimate, locale, words);
  const info = strengthInfo(estimate, recipe.method);
  const figures = {
    drinks: display.drinks ?? "",
    grams: display.grams ?? "",
    count: display.drinksPluralValue,
  };
  const insufficient = estimate.state === "insufficient";
  // Spec 0096 AC-11: no fixed amount renders like insufficient (muted, same place).
  const noEstimate = estimate.state === "noEstimate";
  const muted = insufficient || noEstimate;
  const text =
    estimate.state === "full"
      ? t("recipe.strength.full", { ...figures, abv: display.abv ?? "" })
      : estimate.state === "drinksOnly"
        ? `${t("recipe.strength.drinksOnly", figures)} · ${t(
            info.noAbvReason === "blend"
              ? "recipe.strength.blendNote"
              : "recipe.strength.topUpNote",
          )}`
        : noEstimate
          ? t("recipe.strength.noEstimate")
          : t("recipe.strength.insufficient");
  const dilution =
    info.dilution === "none"
      ? t("recipe.strength.dilutionNone")
      : t(
          info.dilution === "shake"
            ? "recipe.strength.dilutionShake"
            : "recipe.strength.dilutionStir",
          { percent: words.percent(formatNumber(estimate.dilutionPercent, locale, 0)) },
        );

  return (
    <>
      <View style={styles.line}>
        <Text
          variant="bodySmall"
          muted={muted}
          style={styles.lineText}
          accessibilityLabel={`${t("recipe.strength.label")}: ${text}`}
        >
          {text}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("recipe.strength.infoLabel")}
          accessibilityState={{ expanded: open }}
          hitSlop={12}
          onPress={() => {
            if (!open) {
              // AC-12: only opening sends the event, never closing.
              const event = buildStrengthInfoOpenedEvent({
                recipeId: recipe.id,
                state: estimate.state,
                platform: Platform.OS === "android" ? "android" : "ios",
              });
              if (event) track(event.name, event.properties);
            }
            setOpen(!open);
          }}
          style={(state) => [styles.infoButton, { opacity: state.pressed ? 0.6 : 1 }]}
        >
          <Text variant="label" muted>
            ⓘ
          </Text>
        </Pressable>
      </View>
      {open && (
        <View style={[styles.panel, { borderColor: theme.border }]}>
          {muted ? (
            <Text variant="bodySmall">
              {t(
                noEstimate ? "recipe.strength.noEstimateInfo" : "recipe.strength.insufficientInfo",
              )}
            </Text>
          ) : (
            <>
              <Text variant="bodySmall">{t("recipe.strength.infoEstimate")}</Text>
              {info.noAbvReason && (
                <Text variant="bodySmall">
                  {t(
                    info.noAbvReason === "blend"
                      ? "recipe.strength.noAbvBlend"
                      : "recipe.strength.noAbvTopUp",
                  )}
                </Text>
              )}
              <Text variant="bodySmall">{`• ${dilution}`}</Text>
              <Text variant="bodySmall">
                {`• ${t("recipe.strength.standardDrink", {
                  grams: formatNumber(estimate.gramsPerDrink, locale, 0),
                })}`}
              </Text>
              {info.showPartSize && (
                <Text variant="bodySmall">
                  {`• ${t("recipe.strength.partSize", {
                    ml: formatNumber(DEFAULT_PART_SIZE.ml, locale, 0),
                  })}`}
                </Text>
              )}
            </>
          )}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    flexShrink: 1,
    maxWidth: "100%",
  },
  lineText: {
    flexShrink: 1,
  },
  infoButton: {
    minWidth: 24,
    minHeight: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  panel: {
    width: "100%",
    gap: Spacing.one,
    padding: Spacing.three,
    borderWidth: 1,
    borderRadius: Radii.medium,
  },
});
