"use client";

import { useTranslations } from "next-intl";
import { useAgeGateState } from "@/age-gate/age-gate-store";
import { Chip } from "@/components/chip";
import { setDrinkFilter, useDrinkFilter } from "./drink-filter-store";

// The adult "Mocktails only" toggle: pressed, every recipe list shows only
// mocktail safe recipes; released, all drinks. Shown only to a confirmed
// adult. A visitor in the under age mocktails only mode is always filtered
// and gets the plain badge instead (spec 0063 AC-3, AC-15). Renders nothing
// until hydration, when the stored choice can be read.
export function DrinkFilterToggle() {
  const t = useTranslations("mocktails");
  const gateState = useAgeGateState();
  const drinkFilter = useDrinkFilter();

  if (gateState !== "confirmed" || drinkFilter === null) {
    return null;
  }

  return (
    <Chip
      selected={drinkFilter === "mocktails"}
      onSelectedChange={(selected) => setDrinkFilter(selected ? "mocktails" : "all")}
    >
      {t("toggle")}
    </Chip>
  );
}
