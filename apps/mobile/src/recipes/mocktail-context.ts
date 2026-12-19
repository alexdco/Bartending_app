import { createContext, useContext } from "react";
import type { MocktailPicks, MocktailVersion } from "@bartendingapp/shared";

export interface MocktailState {
  /** AC-1: the switch shows only for an eligible recipe. */
  readonly eligible: boolean;
  /**
   * Spec 0097 AC-1, AC-16: every alcoholic line has a swap
   * (`hasFullMocktailVersion`), so "Add to party" can add it as a mocktail.
   */
  readonly fullVersion: boolean;
  readonly enabled: boolean;
  /** The mocktail version while on; null while off or ineligible. */
  readonly version: MocktailVersion | null;
  /**
   * The effective per line picks: owned swap defaults with explicit picks over
   * them (spec 0097 AC-10). Spec 0083 AC-11 "Save as my version" reads them.
   */
  readonly picks: MocktailPicks;
  setEnabled: (enabled: boolean) => void;
  /** Spec 0083 AC-7: turns the view off when a version is selected, with no toggle event. */
  turnOff: () => void;
  pick: (lineKey: string, substituteIngredientId: string) => void;
}

export const MocktailContext = createContext<MocktailState | null>(null);

/** The recipe screen's mocktail state (spec 0076), or null outside a `MocktailProvider`. */
export function useMocktail(): MocktailState | null {
  return useContext(MocktailContext);
}
