"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { buyShoppingListItem } from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { drinkIdeasQueryKeyPrefix } from "@/drink-ideas/use-drink-ideas";
import { shoppingListQueryKeyPrefix } from "@/shopping-list/use-shopping-list";
import { pantryQueryKeyPrefix } from "./use-pantry";
import { unlockIngredientsQueryKeyPrefix } from "./use-unlock-ingredients";

const recommendationsQueryKeyPrefix = ["recommendations"] as const;

// Spec 0070 AC-7: "I have it" adds the ingredient to the pantry and, when it
// was on the shopping list, removes it in the same transaction. No optimistic
// write; onSettled returns the refetches so the row stays disabled until the
// ranking has caught up.
export function useMarkUnlockOwned() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ ingredientId }: { ingredientId: string }) =>
      buyShoppingListItem(supabase, ingredientId),
    onSettled: () =>
      Promise.all(
        [
          pantryQueryKeyPrefix,
          shoppingListQueryKeyPrefix,
          drinkIdeasQueryKeyPrefix,
          recommendationsQueryKeyPrefix,
          unlockIngredientsQueryKeyPrefix,
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });
}
