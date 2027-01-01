import type { TFunction } from "i18next";
import {
  batchCountPluralValue,
  batchCountText,
  localizeDecimalText,
  type BatchCount,
  type BatchLine,
  type BatchResult,
  type Locale,
} from "@bartendingapp/shared";

// The text of one batch line, shared by the on screen result
// (BatchResultLines) and the copied text (batchCopyText, spec 0113 AC-12),
// so the copy always matches the screen.

// A count reads with its plural word (i18next picks the suffix by count); a
// plain count ("each") is the number alone. A range shows both ends with the
// word once, chosen by the high end ("2–3 dashes", spec 0054 AC-5).
export function batchCountLabel(count: BatchCount, t: TFunction, locale: Locale): string {
  return count.unit === "each"
    ? batchCountText(count, locale)
    : t(`batch.${count.unit}`, {
        count: batchCountPluralValue(count),
        value: batchCountText(count, locale),
      });
}

/**
 * The amount shown for a line: the stored measure for an unscaled line (only
 * its decimal separator localized, spec 0055 AC-4), the batch amount, or a
 * count plus its "≈" volume once that reaches 1/4 oz (spec 0054 AC-4).
 */
export function batchLineAmount(line: BatchLine, t: TFunction, locale: Locale): string | null {
  if (line.state === "unscaled") {
    return line.measure === null ? null : localizeDecimalText(line.measure, locale);
  }
  if (line.count === null) return line.displayAmount;
  const count = batchCountLabel(line.count, t, locale);
  return line.approxAmount === null
    ? count
    : `${count} ${t("batch.approx", { amount: line.approxAmount })}`;
}

/**
 * The batch as plain text for "Copy result" (spec 0113 AC-12): the header,
 * one line per included ingredient, the water line, and the total.
 */
export function batchCopyText(
  result: BatchResult,
  header: string,
  t: TFunction,
  locale: Locale,
): string {
  const line = (name: string, amount: string) => t("batch.copyLine", { name, amount });
  const ingredientLines = result.lines.flatMap((batchLine) => {
    if (batchLine.state === "excluded") return [];
    const amount = batchLineAmount(batchLine, t, locale);
    return amount === null ? [batchLine.name] : [line(batchLine.name, amount)];
  });
  return [
    header,
    ...ingredientLines,
    ...(result.waterLine ? [line(t("batch.water"), result.waterLine.displayAmount)] : []),
    ...(result.totalDisplayAmount === null
      ? []
      : [line(t("batch.total"), result.totalDisplayAmount)]),
  ].join("\n");
}
