import { useQuery } from "@tanstack/react-query";
import { fetchUnlockIngredients, type Locale } from "@bartendingapp/shared";
import { useActiveLocale } from "@/i18n";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/auth/use-session";
import { useMocktailsQuery } from "@/mocktails/mocktails-context";

export const unlockIngredientsQueryKeyPrefix = ["unlockIngredients"] as const;

export function unlockIngredientsQueryKey(locale: Locale, mocktailsOnly: boolean) {
  return [...unlockIngredientsQueryKeyPrefix, locale, { mocktailsOnly }] as const;
}

// Spec 0070 AC-1: the screen enables this only once the pantry has items; it
// also waits for the guest session and the mocktails flag (AC-8).
export function useUnlockIngredients({ enabled }: { enabled: boolean }) {
  const locale = useActiveLocale();
  const { session } = useSession();
  const { mocktailsOnly, ready } = useMocktailsQuery();

  return useQuery({
    queryKey: unlockIngredientsQueryKey(locale, mocktailsOnly),
    queryFn: () => fetchUnlockIngredients(supabase, { locale, mocktailsOnly }),
    enabled: enabled && session !== null && ready,
  });
}
