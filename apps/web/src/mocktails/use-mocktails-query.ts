"use client";

import { shouldFilterMocktails } from "@bartendingapp/shared";
import { useMocktailsState } from "@/age-gate/age-gate-store";
import { useDrinkFilter } from "./drink-filter-store";

export interface MocktailsQueryFlag {
  /**
   * Pass to the shared fetcher and put in the query key (spec 0063 AC-5).
   * True in mocktails only mode, or when an adult turned on the toggle.
   */
  readonly mocktailsOnly: boolean;
  /** False until both the mode and the toggle are known; AND it into `enabled` (AC-19). */
  readonly ready: boolean;
}

// The two values every filtered list query needs, from one read of the gate
// store and the drink filter, so no list can fetch (and paint) before both
// are known.
export function useMocktailsQuery(): MocktailsQueryFlag {
  const state = useMocktailsState();
  const drinkFilter = useDrinkFilter();
  return {
    mocktailsOnly: shouldFilterMocktails({
      mocktailsMode: state === true,
      drinkFilter: drinkFilter ?? "all",
    }),
    ready: state !== "unknown" && drinkFilter !== null,
  };
}
