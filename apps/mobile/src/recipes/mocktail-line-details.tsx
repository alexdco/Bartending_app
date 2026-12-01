import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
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
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { lineAmountText, localizedMeasure } from "./line-amount";
import { useSubstituteAmountText } from "./use-substitute-amount-text";

// Make it a mocktail (spec 0076): what a mocktail line shows under its name,
// matching web's mocktail-line-details.tsx.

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
 * A swap's adjusted amount in the screen's toggle unit (AC-3, AC-4). At ratio
 * 1 it reads exactly like the original line. Otherwise a parseable amount is
 * scaled through `formatSubstituteAmount` (dashes and counts included) and
 * never shows a ratio phrase; an unparseable one keeps its measure text and
 * adds the phrase.
 */
export function useSwapAmountText(unit: ConvertibleUnit, locale: Locale) {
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

export interface MocktailLineDetailsProps {
  line: MocktailLine;
  unit: ConvertibleUnit;
  locale: Locale;
  onPick: (lineKey: string, substituteIngredientId: string) => void;
}

function Tag({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <Text variant="label" style={[styles.tag, { borderColor: theme.border, color: theme.text }]}>
      {children}
    </Text>
  );
}

export function MocktailLineDetails({ line, unit, locale, onPick }: MocktailLineDetailsProps) {
  const { t } = useTranslation();

  // AC-6: an alcoholic line without a swap is never left unlabeled.
  if (line.kind === "no_swap" || line.kind === "not_checked") {
    return (
      <View style={styles.tags}>
        <Tag>
          {line.kind === "no_swap" ? t("mocktail.noGoodSwap") : t("mocktail.notCheckedYet")}
        </Tag>
      </View>
    );
  }
  if (line.kind !== "swapped" || line.original === null) {
    return null;
  }

  // AC-8, AC-9: the spec 0065 tags.
  const tags = [
    line.alreadyInDrink ? t("substitutes.alreadyInDrink") : null,
    line.addedAllergens.length > 0
      ? t("substitutes.addsAllergens", {
          allergens: line.addedAllergens
            .map((allergen) => t(`recipe.allergenLabels.${allergen}`))
            .join(", "),
        })
      : null,
    line.allergensUnknown ? t("substitutes.checkAllergens") : null,
  ].filter((tag): tag is string => tag !== null);

  return (
    <View style={styles.details}>
      {/* Already read in the line's accessibility label (AC-16). */}
      <Text variant="bodySmall" muted importantForAccessibility="no" accessibilityElementsHidden>
        {t("mocktail.replaces", { ingredient: line.original.name })}
      </Text>
      {line.note && <Text variant="bodySmall">{line.note}</Text>}
      {tags.length > 0 && (
        <View style={styles.tags}>
          {tags.map((tag) => (
            <Tag key={tag}>{tag}</Tag>
          ))}
        </View>
      )}
      {line.alternatives.length > 1 && (
        <OtherOptions line={line} unit={unit} locale={locale} onPick={onPick} />
      )}
    </View>
  );
}

/** AC-5: every swap of the line in rank order, the selected one marked. */
function OtherOptions({ line, unit, locale, onPick }: MocktailLineDetailsProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const swapAmountText = useSwapAmountText(unit, locale);
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.details}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        hitSlop={8}
        onPress={() => setOpen(!open)}
        style={styles.otherOptionsButton}
      >
        <Text variant="label" style={styles.underline}>
          {t("mocktail.otherOptions")}
        </Text>
      </Pressable>
      {open &&
        line.alternatives.map((option) => {
          const amount = swapAmountText({
            measure: line.measure,
            amountUnit: line.amountUnit,
            amountValue: option.amountValue,
            amountMaxValue: option.amountMaxValue,
            ratio: option.ratio,
            ratioPhrase: option.ratioPhrase,
          });
          const title = amount ? `${amount} · ${option.name}` : option.name;
          return (
            <Pressable
              key={option.substituteIngredientId}
              accessibilityRole="button"
              accessibilityState={{ selected: option.selected }}
              onPress={() => onPick(line.lineKey, option.substituteIngredientId)}
              style={(state) => [
                styles.option,
                {
                  borderColor: option.selected ? theme.accent : theme.border,
                  opacity: state.pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text variant="body">
                {title}
                {option.selected && (
                  <Text variant="bodySmall" muted>
                    {` · ${t("mocktail.inUse")}`}
                  </Text>
                )}
              </Text>
              {option.note && (
                <Text variant="bodySmall" muted>
                  {option.note}
                </Text>
              )}
            </Pressable>
          );
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  details: {
    gap: Spacing.one,
  },
  tags: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.one,
  },
  tag: {
    borderWidth: 1,
    borderRadius: Radii.full,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
  },
  otherOptionsButton: {
    alignSelf: "flex-start",
    minHeight: 44,
    justifyContent: "center",
  },
  underline: {
    textDecorationLine: "underline",
  },
  option: {
    gap: Spacing.half,
    borderWidth: 1,
    borderRadius: Radii.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
});
