"use client";

import { useLocale, useTranslations } from "next-intl";
import { Text } from "@/components/text";
import type { BatchLine, BatchResult, Locale } from "@bartendingapp/shared";
import { batchLineAmount } from "./batch-line-text";

// A computed batch's lines, water line, and total, shared by the recipe
// page's batch panel, the party planner's drink cards (spec 0072 AC-6), and
// the standalone batch calculator (spec 0113 AC-7), so all show a batch
// exactly the same way.

export function BatchResultLines({ result }: { result: BatchResult }) {
  const t = useTranslations("batch");
  const locale = useLocale() as Locale;
  const lineAmount = (line: BatchLine) => batchLineAmount(line, t, locale);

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
