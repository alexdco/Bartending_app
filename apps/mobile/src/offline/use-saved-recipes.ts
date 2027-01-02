// Spec 0114 AC-12: the recipes readable offline, for Home's Saved for
// offline section. Read from the query cache the persister restored, ordered
// by the keep set snapshot (recently viewed, then favorites).
import { useIsRestoring, useQueryClient } from "@tanstack/react-query";
import {
  RECIPE_DETAIL_PATH,
  savedDetailEntry,
  savedRecipeList,
  type RecipeDetail,
  type SavedRecipeListItem,
} from "@bartendingapp/shared";

import { useActiveLocale } from "@/i18n";
import { useMocktailsOnly } from "@/mocktails/mocktails-context";
import { keepSetFavoriteIds, keepSetRecentIds } from "./keep-set";

/** The saved recipes, or null while the cache and the keep set snapshot are still loading. */
export function useSavedRecipes(): readonly SavedRecipeListItem[] | null {
  const queryClient = useQueryClient();
  const restoring = useIsRestoring();
  const locale = useActiveLocale();
  const mocktailsOnly = useMocktailsOnly();

  // Restore loads the keep set snapshot before it hands the cache over, so
  // once it is done the order is known.
  if (restoring) return null;

  const entries = queryClient
    .getQueriesData<RecipeDetail | null>({ queryKey: [...RECIPE_DETAIL_PATH] })
    .flatMap(([queryKey, detail]) => {
      const entry = savedDetailEntry(queryKey, detail);
      return entry === null ? [] : [entry];
    });

  return savedRecipeList(entries, keepSetRecentIds(), keepSetFavoriteIds(), locale, mocktailsOnly);
}
