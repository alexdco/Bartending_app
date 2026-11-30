"use client";

import { useLocale, useTranslations } from "next-intl";
import { Text } from "@/components/text";
import {
  batchCountPluralValue,
  batchCountText,
  localizeDecimalText,
  type BatchCount,
  type BatchLine,
  type BatchResult,
  type Locale,
} from "@bartendingapp/shared";

// A computed batch's lines, water line, and total, shared by the recipe
// page's batch panel and the party planner's drink cards (spec 0072 AC-6), so
// both show a batch exactly the same way.

const COUNT_KEYS = {
  dash: "countDash",
  splash: "countSplash",
  drop: "countDrop",
} as const satisfies Record<Exclude<BatchCount["unit"], "each">, string>;

export function BatchResultLines({ result }: { result: BatchResult }) {
  const t = useTranslations("batch");
  const locale = useLocale() as Locale;

  // A count reads with its plural word; a plain count ("each") is the number
  // alone. A dash or splash adds its "≈" volume once it reaches 1/4 oz
  // (spec 0054 AC-4).
  // A range shows both ends with the word once, chosen by the high end
  // ("2–3 dashes", spec 0054 AC-5).
  const countText = (count: BatchCount) =>
    count.unit === "each"
      ? batchCountText(count, locale)
      : t(COUNT_KEYS[count.unit], {
          count: batchCountPluralValue(count),
          value: batchCountText(count, locale),
        });

  const lineAmount = (line: BatchLine) => {
    // Stored measure text, with only its decimal separator localized (spec 0055 AC-4).
    if (line.state === "unscaled") {
      return line.measure === null ? null : localizeDecimalText(line.measure, locale);
    }
    if (line.count === null) return line.displayAmount;
    const count = countText(line.count);
    return line.approxAmount === null
      ? count
      : `${count} ${t("approx", { amount: line.approxAmount })}`;
  };

  return (
    <div className="flex flex-col gap-two border-t border-border pt-three">
      <ul className="flex flex-col gap-one">
        {result.lines.map((line) => {
          if (line.state === "excluded") {
            return null;
          }
          return (
            <li key={line.ingredientId} className="flex items-center justify-between gap-two">
              <Text variant="body">{line.name}</Text>
              <Text variant="body">
                {lineAmount(line)}
                {line.state === "unscaled" && (
                  <Text variant="bodySmall" as="span" muted className="ml-one">
                    {t("notScaled")}
                  </Text>
                )}
                {line.state === "uncategorized" && (
                  <Text variant="bodySmall" as="span" muted className="ml-one">
                    {t("uncategorized")}
                  </Text>
                )}
              </Text>
            </li>
          );
        })}
        {result.waterLine && (
          <li className="flex items-center justify-between gap-two">
            <Text variant="body">{t("water")}</Text>
            <Text variant="body">{result.waterLine.displayAmount}</Text>
          </li>
        )}
      </ul>

      {result.nothingToDiluteNote && (
        <Text variant="bodySmall" muted>
          {t("nothingToDiluteNote")}
        </Text>
      )}

      {result.totalDisplayAmount !== null && (
        <div className="flex items-center justify-between gap-two border-t border-border pt-two">
          <Text variant="label">{t("total")}</Text>
          <Text variant="label">{result.totalDisplayAmount}</Text>
        </div>
      )}
    </div>
  );
}
