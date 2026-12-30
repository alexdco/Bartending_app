import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import {
  substituteRatioPhrase,
  type ConvertibleUnit,
  type Locale,
  type PickedHomeSwap,
  type RecipeIngredientDetail,
} from "@bartendingapp/shared";

import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useSwapAmountText } from "./mocktail-line-details";

// Swaps for home users (spec 0111): what a lacking recipe line lists under
// its name, matching web's home-swaps.tsx. Information only (AC-7).

function scale(value: number | null, ratio: number): number | null {
  return value === null ? null : value * ratio;
}

function Tag({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <Text variant="label" style={[styles.tag, { borderColor: theme.border, color: theme.text }]}>
      {children}
    </Text>
  );
}

interface HomeSwapListProps {
  readonly line: RecipeIngredientDetail;
  readonly picked: readonly PickedHomeSwap[];
  readonly unit: ConvertibleUnit;
  readonly locale: Locale;
}

/** AC-2, AC-4: up to 3 swaps, owned first, each with its amount, note, and tags. */
function HomeSwapList({ line, picked, unit, locale }: HomeSwapListProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const swapAmountText = useSwapAmountText(unit, locale);
  const parseable = line.amountValue !== null && line.amountUnit !== null;

  return (
    <View style={styles.details}>
      {/* A plain View's label is never read, so the line's name rides on the
          heading; the swaps below stay separate announcements. */}
      <Text
        variant="bodySmall"
        muted
        accessibilityRole="header"
        accessibilityLabel={t("homeSwaps.listLabel", { ingredient: line.name })}
      >
        {t("homeSwaps.heading")}
      </Text>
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
          swap.owned ? t("homeSwaps.inYourPantry") : null,
          swap.alreadyInDrink ? t("substitutes.alreadyInDrink") : null,
          swap.addedAllergens.length > 0
            ? t("substitutes.addsAllergens", {
                allergens: swap.addedAllergens
                  .map((allergen) => t(`recipe.allergenLabels.${allergen}`))
                  .join(", "),
              })
            : null,
          swap.allergensUnknown ? t("substitutes.checkAllergens") : null,
        ].filter((tag): tag is string => tag !== null);

        return (
          <View
            key={swap.substituteIngredientId}
            style={[styles.option, { borderColor: swap.owned ? theme.accent : theme.border }]}
          >
            <Text variant="body">{amount ? `${amount} · ${swap.name}` : swap.name}</Text>
            {swap.note && (
              <Text variant="bodySmall" muted>
                {swap.note}
              </Text>
            )}
            {tags.length > 0 && (
              <View style={styles.tags}>
                {tags.map((tag) => (
                  <Tag key={tag}>{tag}</Tag>
                ))}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

export interface HomeSwapBlockProps {
  readonly line: RecipeIngredientDetail;
  readonly picked: readonly PickedHomeSwap[];
  readonly unit: ConvertibleUnit;
  readonly locale: Locale;
  /** `open` lists the swaps; `collapsed` shows a closed "Swaps (N)" toggle (AC-5). */
  readonly display: "open" | "collapsed";
  /** Called each time a closed toggle opens; the list dedupes per line (AC-11). */
  readonly onOpened?: () => void;
}

/** One line's home swaps: an open list, or a toggle that is closed on every mount. */
export function HomeSwapBlock({
  line,
  picked,
  unit,
  locale,
  display,
  onOpened,
}: HomeSwapBlockProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  if (display === "open") {
    return <HomeSwapList line={line} picked={picked} unit={unit} locale={locale} />;
  }

  return (
    <View style={styles.details}>
      <Pressable
        accessibilityRole="button"
        // The visible text first, then the line, so each toggle is told apart.
        accessibilityLabel={t("homeSwaps.toggleLabel", {
          count: picked.length,
          ingredient: line.name,
        })}
        accessibilityState={{ expanded: open }}
        hitSlop={8}
        onPress={() => {
          if (!open) {
            onOpened?.();
          }
          setOpen(!open);
        }}
        style={styles.toggle}
      >
        <Text variant="label" style={styles.underline}>
          {t("homeSwaps.toggle", { count: picked.length })}
        </Text>
      </Pressable>
      {open && <HomeSwapList line={line} picked={picked} unit={unit} locale={locale} />}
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
  toggle: {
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
