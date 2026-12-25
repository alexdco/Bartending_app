"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { restoreUnlockIngredient } from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { invalidateUnlockAfterWrite, unlockDismissalMutationKey } from "./use-dismiss-unlock";

// Spec 0093 AC-4, AC-9: Undo and Show again. onSettled returns the refetch, so
// the button stays disabled until the entry has left the hidden list.
export function useRestoreUnlock() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: unlockDismissalMutationKey,
    mutationFn: ({ ingredientId }: { ingredientId: string }) =>
      restoreUnlockIngredient(supabase, ingredientId),
    onSettled: () => invalidateUnlockAfterWrite(queryClient),
  });
}
