import { useQuery } from "@tanstack/react-query";
import {
  catalogResultIds,
  eightySixedIngredientIds,
  fetchRecipeIdsUsingIngredients,
  searchResultsUsing86,
  type BartenderSearchResult,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { useBarServiceData } from "@/service/use-bar-service-data";

const NO_MARKS: ReadonlySet<string> = new Set();

// Which search results use an ingredient 86'd at the current bar (spec 0023
// AC-10, search results). Returns keys from searchResultKey. No bar, or the
// service data or lookup still loading or failed, means no marks: the search
// itself never waits on this.
export function useSearch86Marks(
  results: readonly BartenderSearchResult[] | undefined,
  barId: string | null,
): ReadonlySet<string> {
  const serviceData = useBarServiceData(barId);
  const stock86Ids = serviceData.data ? [...eightySixedIngredientIds(serviceData.data)].sort() : [];
  const recipeIds = catalogResultIds(results ?? []);

  const catalogLookup = useQuery({
    queryKey: ["bartender-search-86", barId ?? "none", recipeIds, stock86Ids] as const,
    queryFn: () => fetchRecipeIdsUsingIngredients(supabase, recipeIds, stock86Ids),
    enabled: recipeIds.length > 0 && stock86Ids.length > 0,
  });

  if (!serviceData.data || !results) {
    return NO_MARKS;
  }

  return searchResultsUsing86({
    results,
    serviceData: serviceData.data,
    catalogRecipeIdsUsing86: catalogLookup.data ?? [],
  });
}
