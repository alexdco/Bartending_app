"use client";

import { useQuery } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import { fetchUnlockIngredients, type Locale } from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";

export const unlockIngredientsQueryKeyPrefix = ["unlockIngredients"] as const;

export function unlockIngredientsQueryKey(locale: Locale, mocktailsOnly: boolean) {
  return [...unlockIngredientsQueryKeyPrefix, locale, { mocktailsOnly }] as const;
}

// Spec 0070 AC-1: the page enables this only once the pantry has items, and it
// waits for the mocktails flag so it never ranks with the wrong filter (AC-8).
export function useUnlockIngredients({ enabled }: { enabled: boolean }) {
  const locale = useLocale() as Locale;
  const { mocktailsOnly, ready } = useMocktailsQuery();

  return useQuery({
    queryKey: unlockIngredientsQueryKey(locale, mocktailsOnly),
    queryFn: () => fetchUnlockIngredients(supabase, { locale, mocktailsOnly }),
    enabled: enabled && ready,
  });
}
