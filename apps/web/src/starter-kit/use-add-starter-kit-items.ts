"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { addShoppingListItems } from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { unlockIngredientsQueryKeyPrefix } from "@/pantry/use-unlock-ingredients";
import { shoppingListQueryKeyPrefix } from "@/shopping-list/use-shopping-list";

// Spec 0077 AC-11: one multi row upsert for a single row or Add all. No
// optimistic insert: the row turns "On your list" once the shopping list
// refetch lands, and mutateAsync resolves only after that refetch, so the
// caller's pending state covers the whole wait.
export function useAddStarterKitItems() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (ingredientIds: readonly string[]) => addShoppingListItems(supabase, ingredientIds),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: shoppingListQueryKeyPrefix }),
        // The kit itself depends only on the pantry; spec 0070's ranking shows the list flag.
        queryClient.invalidateQueries({ queryKey: unlockIngredientsQueryKeyPrefix }),
      ]),
  });
}
