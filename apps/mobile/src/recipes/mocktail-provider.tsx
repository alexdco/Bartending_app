import { useMemo, useState, type ReactNode } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  buildMocktailToggledEvent,
  buildMocktailVersion,
  defaultMocktailPicks,
  hasFullMocktailVersion,
  isMocktailEligible,
  mocktailAlternativePickedEventFor,
  type MocktailPicks,
  type RecipeIngredientDetail,
} from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";
import { usePantry } from "@/pantry/use-pantry";

import { MocktailContext, type MocktailState } from "./mocktail-context";

// Make it a mocktail (spec 0076): the recipe screen's one piece of mocktail
// state, matching web's mocktail-provider.tsx. On or off is the route param
// `mocktail=1` (AC-2), so a deep link opens the mocktail version; the per line
// picks (AC-5) live only here, so they reset when the switch goes off or the
// screen remounts. The screen renders this keyed by recipe id, and
// `router.setParams` updates the param without remounting, so picks survive
// a toggle but never carry over to another recipe.
//
// Spec 0097 AC-10: only explicit picks are state. The effective picks are
// the owned swap defaults with explicit picks spread over them, so a pick you
// make always wins, and a pantry that arrives late only moves lines you
// haven't picked.

const NO_OWNED_IDS: ReadonlySet<string> = new Set();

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
  const fullVersion = hasFullMocktailVersion({ mocktailSafe, ingredients: [...ingredients] });
  const [explicitPicks, setExplicitPicks] = useState<MocktailPicks>({});

  // While the pantry loads, or with none, defaults follow rank order (AC-10).
  const { data: pantry } = usePantry();
  const ownedIds = useMemo(
    () => (pantry ? new Set(pantry.map((item) => item.ingredientId)) : NO_OWNED_IDS),
    [pantry],
  );
  const picks = useMemo<MocktailPicks>(
    () => ({ ...defaultMocktailPicks(ingredients, ownedIds), ...explicitPicks }),
    [ingredients, ownedIds, explicitPicks],
  );

  // An ineligible recipe ignores `mocktail=1` and renders the original (AC-2).
  const on = isMocktailParam(mocktail) && eligible;
  const version = useMemo(
    () => (on ? buildMocktailVersion({ ingredients, picks }) : null),
    [on, ingredients, picks],
  );

  const value = useMemo<MocktailState>(
    () => ({
      eligible,
      fullVersion,
      enabled: on,
      version,
      picks,
      setEnabled: (next) => {
        // Only a flip sends this, never a deep link with `mocktail=1`; the
        // counts use the effective picks in place at the flip, also when
        // turning off (0076 AC-15, 0097 AC-10).
        const event = buildMocktailToggledEvent({
          recipeId,
          enabled: next,
          version: buildMocktailVersion({ ingredients, picks }),
          platform: "mobile",
        });
        track(event.name, event.properties);
        if (!next) {
          setExplicitPicks({});
        }
        // Never stored on the device or the account (AC-2).
        router.setParams({ mocktail: next ? "1" : undefined });
      },
      turnOff: () => {
        setExplicitPicks({});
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
        setExplicitPicks((current) => ({ ...current, [lineKey]: substituteIngredientId }));
      },
    }),
    [eligible, fullVersion, on, version, router, recipeId, ingredients, picks],
  );

  return <MocktailContext.Provider value={value}>{children}</MocktailContext.Provider>;
}
