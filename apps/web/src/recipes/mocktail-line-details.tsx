"use client";

import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  CONVERTIBLE_UNITS,
  formatSubstituteAmount,
  unitLabel,
  type ConvertibleUnit,
  type Locale,
  type MocktailLine,
  type RecipeIngredientDetail,
  type SubstituteRatioPhrase,
} from "@bartendingapp/shared";
import { Text } from "@/components/text";
import { lineAmountText, localizedMeasure } from "./line-amount";
import { useSubstituteAmountText } from "./use-substitute-amount-text";

// Make it a mocktail (spec 0076): what a mocktail line shows under its name.

interface SwapAmountInput extends Pick<
  RecipeIngredientDetail,
  "measure" | "amountValue" | "amountMaxValue" | "amountUnit"
> {
  /** amountValue and amountMaxValue are already the original times this ratio. */
  readonly ratio: number;
  readonly ratioPhrase: SubstituteRatioPhrase | null;
}

function isConvertible(unit: string): unit is ConvertibleUnit {
  return (CONVERTIBLE_UNITS as readonly string[]).includes(unit);
}

/**
 * A swap's adjusted amount in the page's toggle unit (AC-3, AC-4). At ratio 1
 * it reads exactly like the original line. Otherwise a parseable amount is
 * scaled through `formatSubstituteAmount` (dashes and counts included) and
 * never shows a ratio phrase; an unparseable one keeps its measure text and
 * adds the phrase.
 */
export function useSwapAmountText(unit: ConvertibleUnit) {
  const locale = useLocale() as Locale;
  const { amountText, ratioPhraseText } = useSubstituteAmountText();

  return (input: SwapAmountInput): string | null => {
    if (input.ratio === 1) {
      return lineAmountText(input, unit, locale);
    }
    if (input.amountValue !== null && input.amountUnit !== null) {
      const amount = formatSubstituteAmount({
        amountValue: input.amountValue,
        amountMaxValue: input.amountMaxValue,
        amountUnit: input.amountUnit,
        partsValue: null,
        ratio: 1,
        mode: unit,
        locale,
      });
      // The toggle units read with the list's localized label, like any other line.
      return amount.kind === "amount" && isConvertible(amount.unit)
        ? `${amount.text} ${unitLabel(amount.unit, locale)}`
        : amountText(amount);
    }
    const measure = localizedMeasure(input, locale);
    const phrase = input.ratioPhrase === null ? null : ratioPhraseText(input.ratioPhrase);
    if (phrase === null) {
      return measure;
    }
    return measure === null ? phrase : `${measure} (${phrase})`;
  };
}

/** The selected swap's ratio, for a swapped line. */
export function selectedRatio(line: MocktailLine): number {
  return line.alternatives.find((option) => option.selected)?.ratio ?? 1;
}

const tagClass =
  "w-fit rounded-full border border-border px-two py-half text-label text-text print:border-text";

export interface MocktailLineDetailsProps {
  line: MocktailLine;
  unit: ConvertibleUnit;
  onPick: (lineKey: string, substituteIngredientId: string) => void;
}

export function MocktailLineDetails({ line, unit, onPick }: MocktailLineDetailsProps) {
  const t = useTranslations("mocktail");
  const tSubstitutes = useTranslations("substitutes");
  const tRecipe = useTranslations("recipe");

  // AC-6: an alcoholic line without a swap is never left unlabeled.
  if (line.kind === "no_swap" || line.kind === "not_checked") {
    return (
      <span className={tagClass}>
        {line.kind === "no_swap" ? t("noGoodSwap") : t("notCheckedYet")}
      </span>
    );
  }
  if (line.kind !== "swapped" || line.original === null) {
    return null;
  }

  // AC-8, AC-9: the spec 0065 tags.
  const tags = [
    line.alreadyInDrink ? tSubstitutes("alreadyInDrink") : null,
    line.addedAllergens.length > 0
      ? tSubstitutes("addsAllergens", {
          allergens: line.addedAllergens
            .map((allergen) => tRecipe(`allergenLabels.${allergen}`))
            .join(", "),
        })
      : null,
    line.allergensUnknown ? tSubstitutes("checkAllergens") : null,
  ].filter((tag): tag is string => tag !== null);

  return (
    <>
      {/* Read already in the line's accessible text (AC-16). */}
      <Text variant="bodySmall" muted aria-hidden="true">
        {t("replaces", { ingredient: line.original.name })}
      </Text>
      {line.note && <Text variant="bodySmall">{line.note}</Text>}
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-one">
          {tags.map((tag) => (
            <span key={tag} className={tagClass}>
              {tag}
            </span>
          ))}
        </div>
      )}
      {line.alternatives.length > 1 && <OtherOptions line={line} unit={unit} onPick={onPick} />}
    </>
  );
}

/** AC-5: every swap of the line in rank order, the selected one marked. */
function OtherOptions({ line, unit, onPick }: MocktailLineDetailsProps) {
  const t = useTranslations("mocktail");
  const swapAmountText = useSwapAmountText(unit);
  const [open, setOpen] = useState(false);
  const listId = useId();

  return (
    <div className="flex flex-col gap-one print:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen(!open)}
        className="w-fit text-label text-text underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        {t("otherOptions")}
      </button>
      {open && (
        <ul id={listId} className="flex flex-col gap-one">
          {line.alternatives.map((option) => {
            const amount = swapAmountText({
              measure: line.measure,
              amountUnit: line.amountUnit,
              amountValue: option.amountValue,
              amountMaxValue: option.amountMaxValue,
              ratio: option.ratio,
              ratioPhrase: option.ratioPhrase,
            });
            return (
              <li key={option.substituteIngredientId}>
                <button
                  type="button"
                  aria-pressed={option.selected}
                  onClick={() => onPick(line.lineKey, option.substituteIngredientId)}
                  className={`flex w-full flex-col gap-half rounded-medium border px-three py-two text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                    option.selected ? "border-accent" : "border-border"
                  }`}
                >
                  <Text variant="body" as="span">
                    {amount ? `${amount} · ${option.name}` : option.name}
                    {option.selected && (
                      <Text variant="bodySmall" as="span" muted>
                        {` · ${t("inUse")}`}
                      </Text>
                    )}
                  </Text>
                  {option.note && (
                    <Text variant="bodySmall" as="span" muted>
                      {option.note}
                    </Text>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
