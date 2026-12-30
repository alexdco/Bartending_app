"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import {
  substituteRatioPhrase,
  type ConvertibleUnit,
  type PickedHomeSwap,
  type RecipeIngredientDetail,
} from "@bartendingapp/shared";
import { Text } from "@/components/text";
import { useSwapAmountText } from "./mocktail-line-details";

// Swaps for home users (spec 0111): what a lacking recipe line lists under
// its name. Information only (AC-7): nothing here changes the line, and the
// whole block never prints.

const tagClass = "w-fit rounded-full border border-border px-two py-half text-label text-text";

function scale(value: number | null, ratio: number): number | null {
  return value === null ? null : value * ratio;
}

interface HomeSwapListProps {
  readonly line: RecipeIngredientDetail;
  readonly picked: readonly PickedHomeSwap[];
  readonly unit: ConvertibleUnit;
  readonly id?: string;
}

/** AC-2, AC-4: up to 3 swaps, owned first, each with its amount, note, and tags. */
function HomeSwapList({ line, picked, unit, id }: HomeSwapListProps) {
  const t = useTranslations("homeSwaps");
  const tSubstitutes = useTranslations("substitutes");
  const tRecipe = useTranslations("recipe");
  const swapAmountText = useSwapAmountText(unit);
  const parseable = line.amountValue !== null && line.amountUnit !== null;

  return (
    <div id={id} className="flex flex-col gap-one">
      <Text variant="bodySmall" muted as="p">
        {t("heading")}
      </Text>
      <ul className="flex flex-col gap-one" aria-label={t("listLabel", { ingredient: line.name })}>
        {picked.map((swap) => {
          // The same amount rules as the mocktail lines (spec 0065 AC-3, AC-4).
          const amount = swapAmountText({
            measure: line.measure,
            amountUnit: line.amountUnit,
            amountValue: scale(line.amountValue, swap.ratio),
            amountMaxValue: scale(line.amountMaxValue, swap.ratio),
            ratio: swap.ratio,
            ratioPhrase: parseable ? null : substituteRatioPhrase(swap.ratio),
          });
          const tags = [
            swap.owned ? t("inYourPantry") : null,
            swap.alreadyInDrink ? tSubstitutes("alreadyInDrink") : null,
            swap.addedAllergens.length > 0
              ? tSubstitutes("addsAllergens", {
                  allergens: swap.addedAllergens
                    .map((allergen) => tRecipe(`allergenLabels.${allergen}`))
                    .join(", "),
                })
              : null,
            swap.allergensUnknown ? tSubstitutes("checkAllergens") : null,
          ].filter((tag): tag is string => tag !== null);

          return (
            <li
              key={swap.substituteIngredientId}
              className={`flex flex-col gap-half rounded-medium border px-three py-two ${
                swap.owned ? "border-accent" : "border-border"
              }`}
            >
              <Text variant="body" as="span">
                {amount ? `${amount} · ${swap.name}` : swap.name}
              </Text>
              {swap.note && (
                <Text variant="bodySmall" as="span" muted>
                  {swap.note}
                </Text>
              )}
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-one">
                  {tags.map((tag) => (
                    <span key={tag} className={tagClass}>
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export interface HomeSwapBlockProps {
  readonly line: RecipeIngredientDetail;
  readonly picked: readonly PickedHomeSwap[];
  readonly unit: ConvertibleUnit;
  /** `open` lists the swaps; `collapsed` shows a closed "Swaps (N)" toggle (AC-5). */
  readonly display: "open" | "collapsed";
  /** Called each time a closed toggle opens; the list dedupes per line (AC-11). */
  readonly onOpened?: () => void;
}

/** One line's home swaps: an open list, or a toggle that is closed on every mount. */
export function HomeSwapBlock({ line, picked, unit, display, onOpened }: HomeSwapBlockProps) {
  const t = useTranslations("homeSwaps");
  const [open, setOpen] = useState(false);
  const listId = useId();

  if (display === "open") {
    return (
      <div className="print:hidden">
        <HomeSwapList line={line} picked={picked} unit={unit} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-one print:hidden">
      <button
        type="button"
        aria-expanded={open}
        // The visible text first, then the line, so each toggle is told apart (WCAG 2.5.3).
        aria-label={t("toggleLabel", { count: picked.length, ingredient: line.name })}
        // Only while the list is in the DOM.
        aria-controls={open ? listId : undefined}
        onClick={() => {
          if (!open) {
            onOpened?.();
          }
          setOpen(!open);
        }}
        className="w-fit text-label text-text underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        {t("toggle", { count: picked.length })}
      </button>
      {open && <HomeSwapList id={listId} line={line} picked={picked} unit={unit} />}
    </div>
  );
}
