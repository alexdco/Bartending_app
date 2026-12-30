"use client";

import { useEffect, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { Text } from "@/components/text";
import {
  CONVERTIBLE_UNITS,
  buildHomeSwapsOpenedEvent,
  homeSwapDisplay,
  homeSwapPantryState,
  homeSwapsShownEventFor,
  lineAmountText,
  hasVolumeIngredient,
  mocktailLineKey,
  pickHomeSwaps,
  unitLabel,
  type ConvertibleUnit,
  type HomeSwapDisplay,
  type Locale,
  type MocktailLine,
  type MocktailVersion,
  type PickedHomeSwap,
  type RecipeIngredientDetail,
  type VersionLineMark,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { usePantry } from "@/pantry/use-pantry";
import { useAddPantryItem } from "@/pantry/use-pantry-mutations";
import { useOfflineLock } from "@/offline/use-is-offline";
import { useShoppingList } from "@/shopping-list/use-shopping-list";
import { useAddShoppingListItem } from "@/shopping-list/use-shopping-list-mutations";
import { HomeSwapBlock } from "./home-swaps";
import { MocktailLineDetails, selectedRatio, useSwapAmountText } from "./mocktail-line-details";

export interface IngredientListProps {
  ingredients: readonly RecipeIngredientDetail[];
  /** The mocktail version while the switch is on (spec 0076); null shows the original. */
  mocktail: MocktailVersion | null;
  onPick: (lineKey: string, substituteIngredientId: string) => void;
  /** The single serving toggle unit, held by the recipe page so the batch panel can follow it (spec 0035 AC-6). */
  unit: ConvertibleUnit;
  onUnitChange: (unit: ConvertibleUnit) => void;
  /**
   * Spec 0083 AC-6: a recipe version is shown; one mark per line, in order.
   * Version lines get no pantry or shopping list buttons (AC-7).
   */
  versionMarks?: readonly VersionLineMark[];
  /** `alcoholic_status = 'non_alcoholic'`: the alcohol rule applies to every swap (spec 0111 AC-3). */
  alcoholFree: boolean;
  /** False for a copy that only prints: no home swaps (spec 0111 AC-7). Defaults to true. */
  homeSwaps?: boolean;
}

interface Row {
  readonly line: RecipeIngredientDetail;
  readonly mocktail: MocktailLine | null;
  readonly swapDisplay: HomeSwapDisplay;
  readonly swaps: readonly PickedHomeSwap[];
}

export function IngredientList({
  ingredients,
  mocktail,
  onPick,
  unit,
  onUnitChange,
  versionMarks,
  alcoholFree,
  homeSwaps = true,
}: IngredientListProps) {
  const t = useTranslations("recipe");
  const tVersion = useTranslations("recipeVersion");
  const isVersion = versionMarks !== undefined;
  const tMocktail = useTranslations("mocktail");
  const locale = useLocale() as Locale;
  const swapAmountText = useSwapAmountText(unit);
  const pantry = usePantry();
  const addPantryItem = useAddPantryItem();
  const offline = useOfflineLock();
  const pantryIds = new Set((pantry.data ?? []).map((item) => item.ingredientId));
  const shoppingList = useShoppingList();
  const addShoppingListItem = useAddShoppingListItem();
  const shoppingListIds = new Set((shoppingList.data ?? []).map((item) => item.ingredientId));

  // Spec 0076: while the switch is on, every row is a mocktail line, so the
  // name, amount, and pantry and shopping list actions follow the selected
  // swap (AC-3, AC-10).
  const baseRows = mocktail
    ? mocktail.lines.map((line) => ({ line, mocktail: line as MocktailLine | null }))
    : ingredients.map((line) => ({ line, mocktail: null as MocktailLine | null }));

  // Spec 0111: each line's home swaps, decided once by the shared rules.
  // The pantry is the same list the "In pantry" button reads (AC-2, AC-5).
  const pantryState = homeSwapPantryState({ items: pantry.data, isError: pantry.isError });
  const ownedIds = pantryState === "failed" ? null : pantryIds;
  const recipeIngredientIds = ingredients.map((line) => line.ingredientId);
  // AC-6: mocktail mode on means every line runs under the alcohol rule.
  const excludeAlcoholic = alcoholFree || mocktail !== null;
  const rows: readonly Row[] = baseRows.map(({ line, mocktail: mocktailLine }) => {
    const swaps = homeSwaps
      ? pickHomeSwaps({
          swaps: line.swaps,
          ownedIds,
          recipeIngredientIds,
          excludeAlcoholic,
          originalAllergens: line.allergens,
        })
      : [];
    const swapDisplay = homeSwapDisplay({
      isStaple: line.isStaple,
      isVersionLine: isVersion || !homeSwaps,
      // A mocktail line that is not "unchanged" is an alcoholic line (spec 0076).
      mocktailAlcoholicLine: mocktailLine !== null && mocktailLine.kind !== "unchanged",
      displayableCount: swaps.length,
      pantryState,
      inPantry: pantryIds.has(line.ingredientId),
    });
    return { line, mocktail: mocktailLine, swapDisplay, swaps };
  });

  // Spec 0111 AC-11: home_swaps_shown once per mounted page (the page is
  // keyed by recipe), counts frozen at the first open block;
  // home_swaps_opened once per line key. track() sends nothing while
  // analytics are off.
  const shownSent = useRef(false);
  const openedLines = useRef(new Set<string>());
  const shownEvent = homeSwaps
    ? homeSwapsShownEventFor({
        lines: rows.map((row) => ({ display: row.swapDisplay, picked: row.swaps })),
        mocktailMode: mocktail !== null,
        platform: "web",
      })
    : null;
  useEffect(() => {
    if (shownEvent === null || shownSent.current) {
      return;
    }
    shownSent.current = true;
    track(shownEvent.name, shownEvent.properties);
  });
  const onSwapsOpened = (line: RecipeIngredientDetail) => {
    const key = mocktailLineKey(line);
    if (openedLines.current.has(key)) {
      return;
    }
    openedLines.current.add(key);
    const event = buildHomeSwapsOpenedEvent({ ingredientId: line.ingredientId, platform: "web" });
    track(event.name, event.properties);
  };

  // A recipe written only in parts has nothing to convert, so no toggle (spec 0035 AC-4).
  const hasConvertible = hasVolumeIngredient(rows.map((row) => row.line));

  return (
    <div className="flex flex-col gap-two">
      {hasConvertible && (
        // Spec 0071 AC-7: the unit toggle never prints; the measures it chose do.
        <div className="flex gap-one print:hidden" role="group" aria-label={t("unit")}>
          {CONVERTIBLE_UNITS.map((candidate) => (
            <Chip
              key={candidate}
              selected={unit === candidate}
              onSelectedChange={() => onUnitChange(candidate)}
            >
              {unitLabel(candidate, locale)}
            </Chip>
          ))}
        </div>
      )}
      <ul className="flex flex-col gap-one">
        {rows.map(({ line: ingredient, mocktail: mocktailLine, swapDisplay, swaps }, index) => {
          const mark = versionMarks?.[index];
          const inPantry = pantryIds.has(ingredient.ingredientId);
          const onShoppingList = shoppingListIds.has(ingredient.ingredientId);
          const swapped = mocktailLine?.kind === "swapped" ? mocktailLine : null;
          // A swapped line shows its adjusted amount (spec 0076 AC-3, AC-4).
          const amount = swapped
            ? swapAmountText({ ...swapped, ratio: selectedRatio(swapped) })
            : lineAmountText(ingredient, unit, locale);
          const visibleLine = (
            <>
              {amount ? `${amount} ` : ""}
              {ingredient.name}
            </>
          );
          return (
            // `wrap-break-word` keeps each flex child at least one word wide, so a
            // Korean name never splits mid word at 360 px (spec 0051, AC-11).
            // On a narrow screen the buttons wrap under the name, left aligned,
            // instead of squeezing their labels into broken words; Chinese labels
            // are also kept whole by globals.css (spec 0052, AC-11).
            // Keyed by line, never by ingredient: two lines can swap to the
            // same ingredient (spec 0076 AC-9).
            <li
              key={mocktailLineKey(ingredient)}
              className="flex flex-wrap items-center justify-between gap-two wrap-break-word"
            >
              <div className="flex min-w-0 flex-col gap-half">
                {swapped?.original ? (
                  <Text variant="body">
                    {/* AC-16: read as "{swap}, replaces {original}, {amount}". */}
                    <span aria-hidden="true">{visibleLine}</span>
                    <span className="sr-only">
                      {amount
                        ? tMocktail("swappedLineLabel", {
                            swap: ingredient.name,
                            original: swapped.original.name,
                            amount,
                          })
                        : tMocktail("swappedLineLabelNoAmount", {
                            swap: ingredient.name,
                            original: swapped.original.name,
                          })}
                    </span>
                  </Text>
                ) : (
                  <Text variant="body">
                    {visibleLine}
                    {/* Spec 0083 AC-6, AC-23: the mark is text, not color alone. */}
                    {mark === "changed" || mark === "added" ? (
                      <span className="ml-two text-label text-text-muted">
                        {mark === "changed" ? tVersion("markChanged") : tVersion("markAdded")}
                      </span>
                    ) : null}
                  </Text>
                )}
                {mocktailLine && (
                  <MocktailLineDetails line={mocktailLine} unit={unit} onPick={onPick} />
                )}
                {(swapDisplay === "open" || swapDisplay === "collapsed") && (
                  <HomeSwapBlock
                    line={ingredient}
                    picked={swaps}
                    unit={unit}
                    display={swapDisplay}
                    onOpened={() => onSwapsOpened(ingredient)}
                  />
                )}
              </div>
              {/* A staple (Ice, Water) is always on hand: no pantry or shopping list actions (spec 0036, AC-10). */}
              {!ingredient.isStaple && !isVersion && (
                <div className="flex flex-wrap items-center gap-two whitespace-nowrap print:hidden">
                  <Button
                    variant={inPantry ? "secondary" : "primary"}
                    disabled={inPantry || offline.locked}
                    aria-label={offline.label}
                    onClick={() =>
                      addPantryItem.mutate({
                        ingredientId: ingredient.ingredientId,
                        name: ingredient.name,
                      })
                    }
                  >
                    {inPantry ? t("inPantry") : t("addToPantry")}
                  </Button>
                  {!inPantry && (
                    <Button
                      variant="secondary"
                      disabled={onShoppingList || offline.locked}
                      aria-label={offline.label}
                      onClick={() =>
                        addShoppingListItem.mutate({
                          ingredientId: ingredient.ingredientId,
                          name: ingredient.name,
                        })
                      }
                    >
                      {onShoppingList ? t("onList") : t("addToShoppingList")}
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
        {addPantryItem.isError && (
          <Text variant="bodySmall" className="text-danger print:hidden" role="alert">
            {t("addPantryFailed")}
          </Text>
        )}
        {addShoppingListItem.isError && (
          <Text variant="bodySmall" className="text-danger print:hidden" role="alert">
            {t("addShoppingListFailed")}
          </Text>
        )}
      </ul>
    </div>
  );
}
