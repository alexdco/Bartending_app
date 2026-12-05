"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  buildMocktailToggledEvent,
  buildMocktailVersion,
  isMocktailEligible,
  mocktailAlternativePickedEventFor,
  type MocktailPicks,
  type RecipeIngredientDetail,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { usePathname, useRouter } from "@/i18n/navigation";
import { MocktailContext, type MocktailState } from "./mocktail-context";
import { MOCKTAIL_QUERY } from "./mocktail-query";

// Make it a mocktail (spec 0076): the recipe page's one piece of mocktail
// state. On or off follows `?mocktail=1` (AC-2); the per line picks (AC-5)
// live only here, so they reset when the switch goes off or the page reloads.
// The page renders this keyed by recipe id, so nothing carries over to
// another recipe.

export interface MocktailProviderProps {
  recipeId: string;
  mocktailSafe: boolean;
  ingredients: readonly RecipeIngredientDetail[];
  /** `?mocktail=1` on the request: the server renders the mocktail version on first paint. */
  initialMocktail: boolean;
  children: ReactNode;
}

export function MocktailProvider({
  recipeId,
  mocktailSafe,
  ingredients,
  initialMocktail,
  children,
}: MocktailProviderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const eligible = isMocktailEligible({ mocktailSafe, ingredients: [...ingredients] });
  // An ineligible recipe ignores `?mocktail=1` and renders the original (AC-2).
  const [enabled, setEnabledState] = useState(initialMocktail && eligible);
  const [picks, setPicks] = useState<MocktailPicks>({});

  const on = enabled && eligible;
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
        // Only a flip sends this, never opening with `?mocktail=1`; the counts
        // use the picks in place at the flip, also when turning off (AC-15).
        const event = buildMocktailToggledEvent({
          recipeId,
          enabled: next,
          version: buildMocktailVersion({ ingredients, picks }),
          platform: "web",
        });
        track(event.name, event.properties);
        setEnabledState(next);
        if (!next) {
          setPicks({});
        }
        // No new history entry and no scroll; only `mocktail=1` is kept (AC-2).
        router.replace(next ? { pathname, query: MOCKTAIL_QUERY } : pathname, { scroll: false });
      },
      pick: (lineKey, substituteIngredientId) => {
        const event =
          version &&
          mocktailAlternativePickedEventFor({
            recipeId,
            version,
            lineKey,
            substituteIngredientId,
            platform: "web",
          });
        if (event) {
          track(event.name, event.properties);
        }
        setPicks((current) => ({ ...current, [lineKey]: substituteIngredientId }));
      },
      turnOff: () => {
        setEnabledState(false);
        setPicks({});
      },
    }),
    [eligible, on, version, router, pathname, recipeId, ingredients, picks],
  );

  return <MocktailContext.Provider value={value}>{children}</MocktailContext.Provider>;
}
