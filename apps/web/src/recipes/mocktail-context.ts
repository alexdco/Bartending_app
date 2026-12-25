"use client";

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
   * The effective per line picks behind `version`: owned swap defaults with
   * explicit picks over them (spec 0097 AC-10). Spec 0083 AC-11 carries them
   * to the editor.
   */
  readonly picks: MocktailPicks;
  setEnabled: (enabled: boolean) => void;
  pick: (lineKey: string, substituteIngredientId: string) => void;
  /**
   * Spec 0083 AC-7: selecting a recipe version turns the view off. No URL
   * change and no toggle event: the version selection owns the URL then.
   */
  turnOff: () => void;
}

export const MocktailContext = createContext<MocktailState | null>(null);

/** The recipe page's mocktail state (spec 0076), or null outside a `MocktailProvider`. */
export function useMocktail(): MocktailState | null {
  return useContext(MocktailContext);
}
