"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import type { MocktailVersion } from "@bartendingapp/shared";
import { Text } from "@/components/text";

// Make it a mocktail (spec 0076): the switch above the ingredient list (AC-1,
// AC-2), the result header (AC-7), and the note above the instructions (AC-11).

export interface MocktailSwitchProps {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  /** Spec 0097 AC-12: the party card names it "Serve as mocktail". Defaults to "Make it a mocktail". */
  label?: string;
  /** Spec 0097 AC-12: disabled while a save is pending. */
  disabled?: boolean;
}

/** A real switch with an accessible name and state (AC-16); never printed (AC-10). */
export function MocktailSwitch({
  enabled,
  onChange,
  label,
  disabled = false,
}: MocktailSwitchProps) {
  const t = useTranslations("mocktail");
  const labelId = useId();

  return (
    <div className="flex items-center justify-between gap-three print:hidden">
      <Text variant="label" id={labelId}>
        {label ?? t("switchLabel")}
      </Text>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-labelledby={labelId}
        disabled={disabled}
        onClick={() => onChange(!enabled)}
        className={`relative inline-flex disabled:cursor-not-allowed disabled:opacity-50 h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
          enabled ? "bg-accent" : "bg-border"
        }`}
      >
        <span
          aria-hidden="true"
          className={`inline-block h-5 w-5 rounded-full bg-surface shadow transition-transform ${
            enabled ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}

/**
 * "Mocktail version" only when every alcoholic line is swapped; otherwise
 * "Lower alcohol version" and what still has alcohol (AC-7). The live region
 * is always mounted, so turning the switch on is announced politely (AC-16).
 */
export function MocktailHeader({ version }: { version: MocktailVersion | null }) {
  const t = useTranslations("mocktail");

  return (
    <div aria-live="polite" className="flex flex-col gap-half">
      {version &&
        (version.fullyAlcoholFree ? (
          <Text variant="subheading" as="p">
            {t("mocktailVersion")}
          </Text>
        ) : (
          <>
            <Text variant="subheading" as="p">
              {t("lowerAlcoholVersion")}
            </Text>
            <Text variant="body">
              {t("stillContains", {
                names: version.remainingAlcoholic.map((line) => line.name).join(", "),
              })}
            </Text>
          </>
        ))}
    </div>
  );
}

export function MocktailInstructionsNote() {
  const t = useTranslations("mocktail");
  return (
    <Text variant="bodySmall" muted>
      {t("instructionsNote")}
    </Text>
  );
}
