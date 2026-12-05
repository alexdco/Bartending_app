import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import {
  formatSubstituteAmount,
  type Locale,
  type PartsLine,
  type QuickBuildIngredient,
  type SubstituteBannerBlock,
} from "@bartendingapp/shared";

import { Card } from "@/components/card";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useSubstituteAmountText } from "@/recipes/use-substitute-amount-text";
import type { QuickBuildUnit } from "@/service/quick-build-unit-storage";
import { SaveAsVersionButton } from "@/recipe-versions/version-header";

export interface SubstituteBannerProps {
  blocks: readonly SubstituteBannerBlock[];
  ingredients: readonly QuickBuildIngredient[];
  /** Quick Build's computeParts lines in parts mode, else null. */
  partsLines: readonly PartsLine[] | null;
  unit: QuickBuildUnit;
  locale: Locale;
  /**
   * Spec 0083 AC-12: the catalog recipe a swap can be saved as a version of;
   * null for a house recipe (versions are of catalog recipes only).
   */
  versionRecipeId: string | null;
}

/**
 * The Quick Build 86'd banner (spec 0065 AC-1 to AC-8), matching web's
 * apps/web/src/service/substitute-banner.tsx: one block per 86'd ingredient
 * with up to three swaps, or a plain line when none can be suggested.
 */
export function SubstituteBanner({
  blocks,
  ingredients,
  partsLines,
  unit,
  locale,
  versionRecipeId,
}: SubstituteBannerProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { amountText } = useSubstituteAmountText();

  if (blocks.length === 0) {
    return null;
  }

  return (
    <View accessibilityLabel={t("substitutes.bannerLabel")} style={styles.banner}>
      {blocks.map((block) => {
        const original = ingredients[block.lineIndex];
        const partsLine = partsLines?.[block.lineIndex];
        const partsValue =
          partsLine?.state === "normal" && partsLine.parts !== null ? partsLine.parts : null;

        return (
          <Card key={block.ingredientId} style={[styles.block, { borderColor: theme.danger }]}>
            <Text variant="heading" accessibilityRole="header">
              {t("substitutes.heading", { ingredient: block.name })}
            </Text>

            {block.picked.outcome === "none_known" && (
              <Text variant="body">{t("substitutes.noneKnown")}</Text>
            )}
            {block.picked.outcome === "none_in_stock" && (
              <Text variant="body">{t("substitutes.noneInStock")}</Text>
            )}

            {block.picked.items.map((item) => {
              const amount = original
                ? amountText(
                    formatSubstituteAmount({
                      amountValue: original.amountValue,
                      amountMaxValue: original.amountMaxValue,
                      amountUnit: original.amountUnit,
                      partsValue: unit === "parts" ? partsValue : null,
                      ratio: item.ratio,
                      mode: unit,
                      locale,
                    }),
                  )
                : null;
              const tags = [
                item.alreadyInDrink ? t("substitutes.alreadyInDrink") : null,
                item.addedAllergens.length > 0
                  ? t("substitutes.addsAllergens", {
                      allergens: item.addedAllergens
                        .map((allergen) => t(`recipe.allergenLabels.${allergen}`))
                        .join(", "),
                    })
                  : null,
                item.allergensUnknown ? t("substitutes.checkAllergens") : null,
              ].filter((tag): tag is string => tag !== null);

              return (
                <View key={item.substituteIngredientId} style={styles.item}>
                  <Text variant="subheading" style={styles.itemName}>
                    {amount ? `${amount} · ${item.name}` : item.name}
                  </Text>
                  {item.note && <Text variant="body">{item.note}</Text>}
                  {versionRecipeId && (
                    <View style={styles.saveRow}>
                      <SaveAsVersionButton
                        recipeId={versionRecipeId}
                        accessibilityLabel={t("recipeVersion.saveSwapAsVersionLabel", {
                          ingredient: item.name,
                        })}
                        start={{
                          kind: "swap",
                          swap: {
                            originalIngredientId: block.ingredientId,
                            substituteIngredientId: item.substituteIngredientId,
                            substituteName: item.name,
                            ratio: item.ratio,
                          },
                        }}
                      />
                    </View>
                  )}
                  {tags.length > 0 && (
                    <View style={styles.tags}>
                      {tags.map((tag) => (
                        <Text
                          key={tag}
                          variant="label"
                          style={[styles.tag, { borderColor: theme.border, color: theme.text }]}
                        >
                          {tag}
                        </Text>
                      ))}
                    </View>
                  )}
                </View>
              );
            })}
          </Card>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    gap: Spacing.three,
  },
  block: {
    gap: Spacing.two,
  },
  item: {
    gap: Spacing.half,
  },
  saveRow: {
    flexDirection: "row",
  },
  itemName: {
    fontWeight: "700",
  },
  tags: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.one,
  },
  tag: {
    borderWidth: 1,
    borderRadius: Radii.full,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
  },
});
