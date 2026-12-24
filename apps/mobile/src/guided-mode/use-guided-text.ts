import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  batchCountPluralValue,
  batchCountText,
  type BatchCount,
  type GuidedComposedText,
  type GuidedCountFormatter,
  type GuidedVessel,
} from "@bartendingapp/shared";

import { useActiveLocale } from "@/i18n";

const VESSEL_KEYS = {
  shaker: "guidedMode.composedAddToShaker",
  mixingGlass: "guidedMode.composedAddToMixingGlass",
  glass: "guidedMode.composedAddToGlass",
} as const satisfies Record<GuidedVessel, string>;

const COUNT_KEYS = {
  dash: "batch.dash",
  splash: "batch.splash",
  drop: "batch.drop",
  slice: "batch.slice",
  wedge: "batch.wedge",
  twist: "batch.twist",
  sprig: "batch.sprig",
  wheel: "batch.wheel",
} as const satisfies Record<Exclude<BatchCount["unit"], "each">, string>;

/**
 * The translated pieces the shared guided logic needs, matching web's
 * use-guided-text.ts: the composed fallback sentences (spec 0103 AC-5) and
 * the batch panel's count words (AC-4).
 */
export function useGuidedText(): {
  readonly composed: GuidedComposedText;
  readonly formatCount: GuidedCountFormatter;
} {
  const { t } = useTranslation();
  const locale = useActiveLocale();

  return useMemo(
    () => ({
      composed: {
        addTo: (vessel) => t(VESSEL_KEYS[vessel]),
        combine: t("guidedMode.composedCombine"),
        method: (method) => t(`methods.${method}`),
        serveIn: (glass) => t("guidedMode.composedServeIn", { glass }),
      },
      // As the batch panel shows a count, with no "≈" volume (AC-4).
      formatCount: (count) =>
        count.unit === "each"
          ? batchCountText(count, locale)
          : t(COUNT_KEYS[count.unit], {
              count: batchCountPluralValue(count),
              value: batchCountText(count, locale),
            }),
    }),
    [t, locale],
  );
}
