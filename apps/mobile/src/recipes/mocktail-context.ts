import { createContext, useContext } from "react";
import type { MocktailPicks, MocktailVersion } from "@bartendingapp/shared";

export interface MocktailState {
  /** AC-1: the switch shows only for an eligible recipe. */
  readonly eligible: boolean;
  readonly enabled: boolean;
  /** The mocktail version while on; null while off or ineligible. */
  readonly version: MocktailVersion | null;
  /** The per line picks in place (spec 0083 AC-11 "Save as my version"). */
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
