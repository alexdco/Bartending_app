"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { isAsNeededOnly, type BatchUnit, type MergedLine } from "@bartendingapp/shared";
import { Text } from "@/components/text";
import { useQuantityText } from "./use-quantity-text";

// The plan's merged shopping list (spec 0072 AC-8, AC-9): one line per
// ingredient with its bottles, total, and counts, the drinks that use it, a
// pantry tag, and a tick that decides what Send adds. Ticks are screen state
// owned by the plan page.

export interface PartyMergedListProps {
  lines: readonly MergedLine[];
  unit: BatchUnit;
  ticks: ReadonlyMap<string, boolean>;
  pantryIds: ReadonlySet<string>;
  onToggle: (ingredientId: string, ticked: boolean) => void;
}

export function PartyMergedList({ lines, unit, ticks, pantryIds, onToggle }: PartyMergedListProps) {
  const t = useTranslations("party");
  const quantity = useQuantityText();
  const baseId = useId();

  return (
    <ul className="flex flex-col gap-one">
      {lines.map((line) => {
        const inputId = `${baseId}-${line.ingredientId}`;
        const pieces = quantity.mergedLine(line, unit);
        const amount = isAsNeededOnly(line)
          ? t("asNeeded")
          : [...pieces, ...(line.asNeeded ? [t("plusAsNeeded")] : [])].join(" · ");
        return (
          <li
            key={line.ingredientId}
            className="flex items-start gap-three rounded-medium border border-border bg-surface px-three py-two break-inside-avoid"
          >
            <input
              id={inputId}
              type="checkbox"
              className="mt-one h-5 w-5 shrink-0 accent-accent print:hidden"
              checked={ticks.get(line.ingredientId) === true}
              onChange={(event) => onToggle(line.ingredientId, event.target.checked)}
            />
            <label htmlFor={inputId} className="flex min-w-0 flex-1 flex-col gap-half">
              <span className="flex flex-wrap items-baseline justify-between gap-two">
                <Text variant="body" as="span">
                  {line.name}
                </Text>
                <Text variant="label" as="span">
                  {amount}
                </Text>
              </span>
              <Text variant="bodySmall" as="span" muted>
                {line.drinkNames.join(", ")}
              </Text>
              {pantryIds.has(line.ingredientId) && (
                <Text variant="bodySmall" as="span" className="text-accent-soft">
                  {t("inPantry")}
                </Text>
              )}
            </label>
          </li>
        );
      })}
    </ul>
  );
}
