import { useMemo, useState, type ReactNode } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  buildMocktailToggledEvent,
  buildMocktailVersion,
  isMocktailEligible,
  mocktailAlternativePickedEventFor,
  type MocktailPicks,
  type RecipeIngredientDetail,
} from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";

import { MocktailContext, type MocktailState } from "./mocktail-context";

// Make it a mocktail (spec 0076): the recipe screen's one piece of mocktail
// state, matching web's mocktail-provider.tsx. On or off is the route param
// `mocktail=1` (AC-2), so a deep link opens the mocktail version; the per line
// picks (AC-5) live only here, so they reset when the switch goes off or the
// screen remounts. The screen renders this keyed by recipe id, and
// `router.setParams` updates the param without remounting, so picks survive
// a toggle but never carry over to another recipe.

/** On is exactly `mocktail=1`; any other value, or a repeated param, is ignored. */
export function isMocktailParam(value: string | readonly string[] | undefined): boolean {
  return value === "1";
}

export interface MocktailProviderProps {
  recipeId: string;
  mocktailSafe: boolean;
  ingredients: readonly RecipeIngredientDetail[];
  children: ReactNode;
}

export function MocktailProvider({
  recipeId,
  mocktailSafe,
  ingredients,
  children,
}: MocktailProviderProps) {
  const router = useRouter();
  const { mocktail } = useLocalSearchParams<{ mocktail?: string | string[] }>();
  const eligible = isMocktailEligible({ mocktailSafe, ingredients: [...ingredients] });
  const [picks, setPicks] = useState<MocktailPicks>({});

  // An ineligible recipe ignores `mocktail=1` and renders the original (AC-2).
  const on = isMocktailParam(mocktail) && eligible;
  const version = useMemo(
    () => (on ? buildMocktailVersion({ ingredients, picks }) : null),
    [on, ingredients, picks],
  );

  const value = useMemo<MocktailState>(
    () => ({
      eligible,
      enabled: on,
      version,
      picks,
      setEnabled: (next) => {
        // Only a flip sends this, never a deep link with `mocktail=1`; the
        // counts use the picks in place at the flip, also when turning off (AC-15).
        const event = buildMocktailToggledEvent({
          recipeId,
          enabled: next,
          version: buildMocktailVersion({ ingredients, picks }),
          platform: "mobile",
        });
        track(event.name, event.properties);
        if (!next) {
          setPicks({});
        }
        // Never stored on the device or the account (AC-2).
        router.setParams({ mocktail: next ? "1" : undefined });
      },
      turnOff: () => {
        setPicks({});
        router.setParams({ mocktail: undefined });
      },
      pick: (lineKey, substituteIngredientId) => {
        const event =
          version &&
          mocktailAlternativePickedEventFor({
            recipeId,
            version,
            lineKey,
            substituteIngredientId,
            platform: "mobile",
          });
        if (event) {
          track(event.name, event.properties);
        }
        setPicks((current) => ({ ...current, [lineKey]: substituteIngredientId }));
      },
    }),
    [eligible, on, version, router, recipeId, ingredients, picks],
  );

  return <MocktailContext.Provider value={value}>{children}</MocktailContext.Provider>;
}
