"use client";

import { useQuery } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import { fetchStarterKitCatalog, type Locale } from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/auth/use-session";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";

export const starterKitCatalogQueryKeyPrefix = ["starterKitCatalog"] as const;

// Spec 0077 AC-13: mode and locale are in the key, and there is no
// placeholder or previous data, so a switch shows the spinner instead of a
// kit for the wrong mode.
export function starterKitCatalogQueryKey(locale: Locale, mocktailsOnly: boolean) {
  return [...starterKitCatalogQueryKeyPrefix, locale, { mocktailsOnly }] as const;
}

const CATALOG_STALE_MS = 10 * 60 * 1000;

export function useStarterKitCatalog() {
  const locale = useLocale() as Locale;
  const { session } = useSession();
  const { mocktailsOnly, ready } = useMocktailsQuery();

  return useQuery({
    queryKey: starterKitCatalogQueryKey(locale, mocktailsOnly),
    queryFn: () => fetchStarterKitCatalog(supabase, { locale, mocktailsOnly }),
    enabled: session !== null && ready,
    // Catalog edits are rare (spec 0077 client state).
    staleTime: CATALOG_STALE_MS,
  });
}
