"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { dismissUnlockIngredient } from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { unlockIngredientsQueryKeyPrefix } from "./use-unlock-ingredients";

// Spec 0093 AC-2: hide an ingredient from the unlock ranking. onSettled
// returns the refetch, so the row stays disabled until the ranking catches up.
export function useDismissUnlock() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ ingredientId }: { ingredientId: string }) =>
      dismissUnlockIngredient(supabase, ingredientId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: unlockIngredientsQueryKeyPrefix }),
  });
}
