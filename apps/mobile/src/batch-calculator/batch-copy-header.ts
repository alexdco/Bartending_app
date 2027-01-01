import type { TFunction } from "i18next";
import { formatNumber, type Locale } from "@bartendingapp/shared";

/** The copied batch's first line: servings and dilution, "no dilution" when none (spec 0113 AC-12). */
export function batchCopyHeader(
  t: TFunction,
  servings: number,
  dilutionPercent: number,
  locale: Locale,
): string {
  const dilution =
    dilutionPercent === 0
      ? t("batchCalculator.copyNoDilution")
      : t("batchCalculator.copyDilution", { percent: formatNumber(dilutionPercent, locale, 1) });
  return t("batchCalculator.copyHeader", { count: servings, dilution });
}
