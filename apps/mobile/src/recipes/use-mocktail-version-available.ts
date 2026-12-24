import { useQuery } from "@tanstack/react-query";
import { fetchMocktailVersionAvailable } from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";

export const mocktailVersionAvailableQueryKey = ["mocktailVersionAvailable"] as const;

/**
 * Spec 0097 AC-5: whether any recipe has a full mocktail version, so the
 * search chip can show. Loading, failed, or false all mean "no chip".
 * Matches web's use-mocktail-version-available.ts.
 */
export function useMocktailVersionAvailable({ enabled }: { readonly enabled: boolean }) {
  const query = useQuery({
    queryKey: mocktailVersionAvailableQueryKey,
    queryFn: () => fetchMocktailVersionAvailable(supabase),
    staleTime: 60 * 60 * 1000,
    enabled,
  });
  return query.data === true;
}
