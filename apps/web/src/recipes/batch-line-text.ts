import type { useTranslations } from "next-intl";
import {
  batchCountPluralValue,
  batchCountText,
  localizeDecimalText,
  type BatchCount,
  type BatchLine,
  type Locale,
} from "@bartendingapp/shared";
import { COUNT_KEYS } from "./count-keys";

// The amount text of one batch line, shared by the on screen result
// (BatchResultLines) and the copied text (batchCopyText, spec 0113 AC-12),
// so the copy always matches the screen.

export type BatchTranslator = ReturnType<typeof useTranslations<"batch">>;

// A count reads with its plural word; a plain count ("each") is the number
// alone. A range shows both ends with the word once, chosen by the high end
// ("2–3 dashes", spec 0054 AC-5).
export function batchCountLabel(count: BatchCount, t: BatchTranslator, locale: Locale): string {
  return count.unit === "each"
    ? batchCountText(count, locale)
    : t(COUNT_KEYS[count.unit], {
        count: batchCountPluralValue(count),
        value: batchCountText(count, locale),
      });
}

/**
 * The amount shown for a line: the stored measure for an unscaled line (only
 * its decimal separator localized, spec 0055 AC-4), the batch amount, or a
 * count plus its "≈" volume once that reaches 1/4 oz (spec 0054 AC-4).
 */
export function batchLineAmount(
  line: BatchLine,
  t: BatchTranslator,
  locale: Locale,
): string | null {
  if (line.state === "unscaled") {
    return line.measure === null ? null : localizeDecimalText(line.measure, locale);
  }
  if (line.count === null) return line.displayAmount;
  const count = batchCountLabel(line.count, t, locale);
  return line.approxAmount === null
    ? count
    : `${count} ${t("approx", { amount: line.approxAmount })}`;
}
