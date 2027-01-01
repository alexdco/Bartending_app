import type { BatchResult, Locale } from "@bartendingapp/shared";
import { batchLineAmount, type BatchTranslator } from "./batch-line-text";

// The batch as plain text for "Copy result" (spec 0113 AC-12): the header,
// one line per included ingredient, the water line, and the total. Built
// with the same line helper BatchResultLines renders with, so the copy
// matches the screen.

export function batchCopyText(
  result: BatchResult,
  header: string,
  t: BatchTranslator,
  locale: Locale,
): string {
  const line = (name: string, amount: string) => t("copyLine", { name, amount });
  const ingredientLines = result.lines.flatMap((batchLine) => {
    if (batchLine.state === "excluded") return [];
    const amount = batchLineAmount(batchLine, t, locale);
    return amount === null ? [batchLine.name] : [line(batchLine.name, amount)];
  });
  return [
    header,
    ...ingredientLines,
    ...(result.waterLine ? [line(t("water"), result.waterLine.displayAmount)] : []),
    ...(result.totalDisplayAmount === null ? [] : [line(t("total"), result.totalDisplayAmount)]),
  ].join("\n");
}
