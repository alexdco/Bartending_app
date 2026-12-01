import {
  formatAmountOrRangeInUnit,
  localizeDecimalText,
  unitLabel,
  type ConvertibleUnit,
  type Locale,
  type RecipeIngredientDetail,
} from "@bartendingapp/shared";

type AmountFields = Pick<
  RecipeIngredientDetail,
  "measure" | "amountValue" | "amountMaxValue" | "amountUnit"
>;

/** Stored measure text with only its decimal separator localized (spec 0055 AC-4). */
export function localizedMeasure(
  ingredient: Pick<AmountFields, "measure">,
  locale: Locale,
): string | null {
  return ingredient.measure === null ? null : localizeDecimalText(ingredient.measure, locale);
}

/**
 * A recipe line's amount as the ingredient list shows it: converted to the
 * toggle unit, else the already coalesced (possibly translated) measure text
 * for any unparseable or part line, unaffected by the toggle. Matches web's
 * line-amount.ts.
 */
export function lineAmountText(
  ingredient: AmountFields,
  unit: ConvertibleUnit,
  locale: Locale,
): string | null {
  // oz selected and the source is already oz: show the original measure
  // text verbatim (preserves "1 1/2" exactly), never re-derived (spec 0021 AC-2).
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
