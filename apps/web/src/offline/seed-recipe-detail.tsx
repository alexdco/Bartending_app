"use client";

import { useEffect } from "react";
import { useIsRestoring, useQueryClient } from "@tanstack/react-query";
import type { Locale, RecipeDetail } from "@bartendingapp/shared";
import { recipeDetailQueryKey } from "@/recipes/use-recipe-detail";

export interface SeedRecipeDetailProps {
  recipe: RecipeDetail;
  locale: Locale;
}

/**
 * Spec 0086 AC-11: writes the recipe the server already fetched into the
 * persisted query cache, with no extra request, so it opens offline later.
 * Waits for the persister's restore, so the seeded copy is the newer one.
 */
export function SeedRecipeDetail({ recipe, locale }: SeedRecipeDetailProps) {
  const queryClient = useQueryClient();
  const isRestoring = useIsRestoring();

  useEffect(() => {
    if (isRestoring) return;
    // The server copy is fetched without a session, so keep a cached
    // isFavorited rather than overwrite it with false.
    queryClient.setQueryData<RecipeDetail>(recipeDetailQueryKey(recipe.id, locale), (cached) =>
      cached ? { ...recipe, isFavorited: cached.isFavorited } : recipe,
    );
  }, [isRestoring, queryClient, recipe, locale]);

  return null;
}
