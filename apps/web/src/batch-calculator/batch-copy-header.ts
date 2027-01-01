import type { useTranslations } from "next-intl";
import { formatNumber, type Locale } from "@bartendingapp/shared";

export type BatchCalculatorTranslator = ReturnType<typeof useTranslations<"batchCalculator">>;

/** The copied batch's first line: servings and dilution, "no dilution" when none (spec 0113 AC-12). */
export function batchCopyHeader(
  t: BatchCalculatorTranslator,
  servings: number,
  dilutionPercent: number,
  locale: Locale,
): string {
  const dilution =
    dilutionPercent === 0
      ? t("copyNoDilution")
      : t("copyDilution", { percent: formatNumber(dilutionPercent, locale, 1) });
  return t("copyHeader", { count: servings, dilution });
}
