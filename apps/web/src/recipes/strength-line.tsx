"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  estimateStrength,
  formatStrength,
  type Locale,
  type RecipeDetail,
  type StrengthWords,
} from "@bartendingapp/shared";
import { Text } from "@/components/text";
import { useMocktail } from "./mocktail-context";

export interface StrengthLineProps {
  recipe: RecipeDetail;
}

/**
 * The recipe header's strength estimate (spec 0078 AC-1, AC-4). Catalog and
 * admin recipes only, hidden while the mocktail view is on. The estimate and
 * every rounding come from the shared estimator.
 */
export function StrengthLine({ recipe }: StrengthLineProps) {
  const locale = useLocale() as Locale;
  const t = useTranslations("recipe.strength");
  const mocktail = useMocktail();

  const estimate = useMemo(
    () => estimateStrength(recipe.ingredients, recipe.method, locale),
    [recipe.ingredients, recipe.method, locale],
  );
  const words = useMemo<StrengthWords>(
    () => ({
      under: (value) => t("under", { value }),
      range: (low, high) => t("range", { low, high }),
      percent: (value) => t("percent", { value }),
    }),
    [t],
  );

  if (recipe.credit !== null || mocktail?.enabled === true || estimate.state !== "full") {
    return null;
  }

  const display = formatStrength(estimate, locale, words);
  return (
    <Text variant="bodySmall">
      <span className="sr-only">{t("label")}: </span>
      {t("full", {
        abv: display.abv ?? "",
        drinks: display.drinks ?? "",
        grams: display.grams ?? "",
        count: display.drinksPluralValue,
      })}
    </Text>
  );
}
