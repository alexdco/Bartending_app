"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  batchCountPluralValue,
  batchCountText,
  type BatchCount,
  type GuidedComposedText,
  type GuidedCountFormatter,
  type GuidedVessel,
  type Locale,
} from "@bartendingapp/shared";

const VESSEL_KEYS = {
  shaker: "composedAddToShaker",
  mixingGlass: "composedAddToMixingGlass",
  glass: "composedAddToGlass",
} as const satisfies Record<GuidedVessel, string>;

const COUNT_KEYS = {
  dash: "countDash",
  splash: "countSplash",
  drop: "countDrop",
  slice: "countSlice",
  wedge: "countWedge",
  twist: "countTwist",
  sprig: "countSprig",
  wheel: "countWheel",
} as const satisfies Record<Exclude<BatchCount["unit"], "each">, string>;

/**
 * The translated pieces the shared guided logic needs: the composed fallback
 * sentences (spec 0103 AC-5) and the batch panel's count words (AC-4).
 */
export function useGuidedText(): {
  readonly composed: GuidedComposedText;
  readonly formatCount: GuidedCountFormatter;
} {
  const t = useTranslations("guidedMode");
  const tMethods = useTranslations("methods");
  const tBatch = useTranslations("batch");
  const locale = useLocale() as Locale;

  return useMemo(
    () => ({
      composed: {
        addTo: (vessel) => t(VESSEL_KEYS[vessel]),
        combine: t("composedCombine"),
        method: (method) => tMethods(method),
        serveIn: (glass) => t("composedServeIn", { glass }),
      },
      // As the batch panel shows a count, with no "≈" volume (AC-4).
      formatCount: (count) =>
        count.unit === "each"
          ? batchCountText(count, locale)
          : tBatch(COUNT_KEYS[count.unit], {
              count: batchCountPluralValue(count),
              value: batchCountText(count, locale),
            }),
    }),
    [t, tMethods, tBatch, locale],
  );
}
