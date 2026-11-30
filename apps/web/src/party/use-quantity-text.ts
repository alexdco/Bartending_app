"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  batchUnitLabel,
  formatBatchAmount,
  formatNumber,
  type BatchUnit,
  type CountedUnit,
  type Locale,
  type MergedLine,
  type QuantityPart,
} from "@bartendingapp/shared";

// Formats party quantities the same way on the plan's merged list and the
// shopping list (spec 0072 AC-8, AC-11): bottles always in ml ("2 × 750 ml"),
// volume in the plan's unit, and counts with their plural word, reusing the
// batch panel's count messages (spec 0054). Numbers follow spec 0055.

const COUNT_KEYS = {
  dash: "countDash",
  splash: "countSplash",
  drop: "countDrop",
} as const satisfies Record<Exclude<CountedUnit, "each">, string>;

export function useQuantityText() {
  const tBatch = useTranslations("batch");
  const locale = useLocale() as Locale;

  const bottles = (count: number, bottleMl: number) =>
    `${formatNumber(count, locale, 0)} × ${formatNumber(bottleMl, locale, 0)} ${batchUnitLabel("ml", locale)}`;

  const count = (value: number, unit: CountedUnit) => {
    const text = formatNumber(value, locale, 2);
    return unit === "each" ? text : tBatch(COUNT_KEYS[unit], { count: value, value: text });
  };

  const volume = (amountMl: number, unit: BatchUnit) => formatBatchAmount(amountMl, unit, locale);

  /** A shopping list row's quantity pieces (from quantityParts) as text. */
  const parts = (pieces: readonly QuantityPart[]) =>
    pieces.map((piece) =>
      piece.kind === "bottles"
        ? bottles(piece.bottles, piece.bottleMl)
        : piece.kind === "volume"
          ? piece.text
          : count(piece.value, piece.unit),
    );

  /**
   * A merged line's amount pieces (AC-8): bottles with the total beside them,
   * or the total alone, then each count. "As needed" is left to the caller.
   */
  const mergedLine = (line: MergedLine, unit: BatchUnit) => {
    const volumePieces =
      line.amountMl === null
        ? []
        : line.bottles !== null && line.bottleMl !== null
          ? [`${bottles(line.bottles, line.bottleMl)} (${volume(line.amountMl, unit)})`]
          : [volume(line.amountMl, unit)];
    return [...volumePieces, ...line.counts.map((entry) => count(entry.value, entry.unit))];
  };

  return { parts, mergedLine };
}
