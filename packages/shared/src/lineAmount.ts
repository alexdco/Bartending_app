// A recipe line's single serving amount as the ingredient list shows it, used
// by the web and mobile recipe pages and by guided mode's checklist (spec
// 0103 AC-4), so all three read the same. Pure, no I/O.

import type { Locale } from "./locale";
import { localizeDecimalText } from "./numberFormat";
import type { RecipeIngredientDetail } from "./recipes";
import { formatAmountOrRangeInUnit, unitLabel, type ConvertibleUnit } from "./units";

export type LineAmountFields = Pick<
  RecipeIngredientDetail,
  "measure" | "amountValue" | "amountMaxValue" | "amountUnit"
>;

/** Stored measure text with only its decimal separator localized (spec 0055 AC-4). */
export function localizedMeasure(
  ingredient: Pick<LineAmountFields, "measure">,
  locale: Locale,
): string | null {
  return ingredient.measure === null ? null : localizeDecimalText(ingredient.measure, locale);
}

/**
 * A recipe line's amount as the ingredient list shows it: converted to the
 * toggle unit, else the already coalesced (possibly translated) measure text
 * for any unparseable or part line, unaffected by the toggle (spec 0035 AC-4).
 */
export function lineAmountText(
  ingredient: LineAmountFields,
  unit: ConvertibleUnit,
  locale: Locale,
): string | null {
  // oz selected and the source is already oz: show the original measure text
  // verbatim (preserves "1 1/2" exactly), never re-derived (spec 0021 AC-2).
  if (unit === "oz" && ingredient.amountUnit === "oz") {
    return localizedMeasure(ingredient, locale);
  }
  const amount = formatAmountOrRangeInUnit(
    ingredient.amountValue,
    ingredient.amountMaxValue,
    ingredient.amountUnit,
    unit,
    locale,
  );
  return amount === null
    ? localizedMeasure(ingredient, locale)
    : `${amount} ${unitLabel(unit, locale)}`;
}
