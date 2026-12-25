import { useQuery } from "@tanstack/react-query";
import { fetchUnlockDismissals, type Locale } from "@bartendingapp/shared";
import { useActiveLocale } from "@/i18n";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/auth/use-session";
import { useMocktailsQuery } from "@/mocktails/mocktails-context";
import { unlockIngredientsQueryKeyPrefix } from "./use-unlock-ingredients";

/** The second key element that marks a hidden list key under the ranking's prefix. */
export const UNLOCK_HIDDEN_KEY_PART = "hidden";

// Spec 0093 AC-13: under the ranking's prefix, so every invalidation that
// refreshes the ranking refreshes the hidden list too.
export function unlockDismissalsQueryKey(locale: Locale, mocktailsOnly: boolean) {
  return [
    ...unlockIngredientsQueryKeyPrefix,
    UNLOCK_HIDDEN_KEY_PART,
    locale,
    { mocktailsOnly },
  ] as const;
}

/** True for a hidden list key; false for a ranking key. */
export const isUnlockHiddenKey = (queryKey: readonly unknown[]): boolean =>
  queryKey[1] === UNLOCK_HIDDEN_KEY_PART;

// Spec 0093 AC-7: loads with the screen, under the same rule as the ranking
// (pantry has items, guest session ready, mocktails flag known).
export function useUnlockDismissals({ enabled }: { enabled: boolean }) {
  const locale = useActiveLocale();
  const { session } = useSession();
  const { mocktailsOnly, ready } = useMocktailsQuery();

  return useQuery({
    queryKey: unlockDismissalsQueryKey(locale, mocktailsOnly),
    queryFn: () => fetchUnlockDismissals(supabase, { locale, mocktailsOnly }),
    enabled: enabled && session !== null && ready,
  });
}
