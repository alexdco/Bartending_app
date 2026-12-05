"use client";

import { createContext, useContext } from "react";
import type { MocktailVersion } from "@bartendingapp/shared";

export interface MocktailState {
  /** AC-1: the switch shows only for an eligible recipe. */
  readonly eligible: boolean;
  readonly enabled: boolean;
  /** The mocktail version while on; null while off or ineligible. */
  readonly version: MocktailVersion | null;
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
