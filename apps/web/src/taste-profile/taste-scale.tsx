"use client";

import { ToggleGroup } from "radix-ui";
import { useTranslations } from "next-intl";
import { TASTE_STEPS, type TasteAxis, type TasteValue } from "@bartendingapp/shared";
import { Text } from "@/components/text";

const STEP_KEYS = {
  [-2]: "stepStronglyDislike",
  [-1]: "stepDislike",
  0: "stepNeutral",
  1: "stepLike",
  2: "stepStronglyLike",
} as const satisfies Readonly<Record<TasteValue, string>>;

export interface TasteScaleProps {
  axis: TasteAxis;
  value: TasteValue;
  onValueChange: (value: TasteValue) => void;
}

/**
 * Spec 0081 AC-1, AC-2: one taste, its single line description, and five
 * segmented steps. Radix ToggleGroup in single mode renders a radiogroup of
 * radios with aria-checked and roving focus; the group is labelled by the
 * taste name, and every step names both the taste and the step.
 */
export function TasteScale({ axis, value, onValueChange }: TasteScaleProps) {
  const t = useTranslations("tasteProfile");
  const nameId = `taste-${axis}-name`;
  const name = t(`taste.${axis}.name`);

  return (
    <div className="flex flex-col gap-two">
      <div className="flex flex-col">
        <Text variant="label" id={nameId}>
          {name}
        </Text>
        <Text variant="bodySmall" muted>
          {t(`taste.${axis}.description`)}
        </Text>
      </div>
      <ToggleGroup.Root
        type="single"
        aria-labelledby={nameId}
        value={String(value)}
        onValueChange={(next) => {
          // Radix emits "" when the selected step is pressed again; keep it.
          const step = TASTE_STEPS.find((candidate) => String(candidate) === next);
          if (step !== undefined && step !== value) onValueChange(step);
        }}
        className="grid grid-cols-5 gap-half rounded-medium border border-border bg-surface p-half"
      >
        {TASTE_STEPS.map((step) => {
          const stepLabel = t(STEP_KEYS[step]);
          return (
            <ToggleGroup.Item
              key={step}
              value={String(step)}
              aria-label={t("stepAccessibleName", { taste: name, step: stepLabel })}
              // AC-2: arrow keys move the selection, as radios do. Radix
              // roving focus only moves focus, so a step selects itself when
              // it gains focus. Tabbing in lands on the selected step, and a
              // click focuses then presses the same step, so neither changes
              // anything extra.
              onFocus={() => {
                if (step !== value) onValueChange(step);
              }}
              className="flex min-h-11 items-center justify-center rounded-small px-one py-one text-center text-body-small leading-body-small text-text transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus data-[state=on]:bg-accent data-[state=on]:text-accent-text"
            >
              {stepLabel}
            </ToggleGroup.Item>
          );
        })}
      </ToggleGroup.Root>
    </div>
  );
}
