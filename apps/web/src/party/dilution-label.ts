"use client";

import { useLocale, useTranslations } from "next-intl";
import { formatNumber, type DilutionLevel, type Locale } from "@bartendingapp/shared";

// The dilution chip labels (spec 0054), shared by the editable drink card and
// the read only one on a shared plan (spec 0089 Value sourcing).

export function useDilutionLabel() {
  const t = useTranslations("batch");
  const locale = useLocale() as Locale;

  /** The chip label for a level: "None", "Custom", or "20%". */
  const label = (level: DilutionLevel): string =>
    level === "none"
      ? t("dilutionNone")
      : level === "custom"
        ? t("dilutionCustom")
        : t("percent", { value: Number(level) });

  /** The read only text: a custom level also names its percent. */
  const describe = (level: DilutionLevel, customPercent: number | null): string =>
    level === "custom" && customPercent !== null
      ? `${label(level)} · ${t("percent", { value: formatNumber(customPercent, locale, 2) })}`
      : label(level);

  return { label, describe };
}
