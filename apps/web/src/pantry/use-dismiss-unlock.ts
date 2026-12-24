"use client";

import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  dismissUnlockIngredient,
  type UnlockDismissal,
  type UnlockIngredient,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";
import { isUnlockHiddenKey } from "./use-unlock-dismissals";
import { unlockIngredientsQueryKeyPrefix } from "./use-unlock-ingredients";

/** Shared by hide and restore, so overlapping writes refetch only once the last one settles. */
export const unlockDismissalMutationKey = ["unlockDismissal"] as const;

/**
 * Spec 0093 AC-13: refresh the ranking and the hidden list, but only when no
 * other hide or restore is still in flight; an earlier refetch could
 * otherwise land before a later write and bring a hidden row back for a moment.
 */
export function invalidateUnlockAfterWrite(queryClient: QueryClient): Promise<void> | undefined {
  return queryClient.isMutating({ mutationKey: unlockDismissalMutationKey }) === 1
    ? queryClient.invalidateQueries({ queryKey: unlockIngredientsQueryKeyPrefix })
    : undefined;
}

const mocktailsOnlyOf = (queryKey: readonly unknown[]): boolean => {
  const options = queryKey[queryKey.length - 1];
  return typeof options === "object" && options !== null && "mocktailsOnly" in options
    ? options.mocktailsOnly === true
    : false;
};

// Spec 0093 AC-2, AC-10: hide an ingredient from the unlock ranking.
export function useDismissUnlock() {
  const queryClient = useQueryClient();
  const { mocktailsOnly } = useMocktailsQuery();

  return useMutation({
    mutationKey: unlockDismissalMutationKey,
    mutationFn: ({ row }: { row: UnlockIngredient }) =>
      dismissUnlockIngredient(supabase, row.ingredientId),
    onMutate: async ({ row }) => {
      await queryClient.cancelQueries({ queryKey: unlockIngredientsQueryKeyPrefix });

      // Remove the row from every cached ranking variant (locale, mode).
      queryClient.setQueriesData<readonly UnlockIngredient[]>(
        {
          queryKey: unlockIngredientsQueryKeyPrefix,
          predicate: (query) => !isUnlockHiddenKey(query.queryKey),
        },
        (rows) => rows?.filter((item) => item.ingredientId !== row.ingredientId),
      );

      // Add it to the front of every cached hidden list in the same tick, so
      // hiding the last row goes straight to the slim section (AC-10). A row
      // ranked outside mocktails mode may be alcoholic, so it never goes into
      // a mocktails hidden list (key invariant); the refetch fills that in.
      const entry: UnlockDismissal = {
        ingredientId: row.ingredientId,
        name: row.name,
        unlockCount: row.unlockCount,
        dismissedAt: new Date().toISOString(),
      };
      queryClient.setQueriesData<readonly UnlockDismissal[]>(
        {
          queryKey: unlockIngredientsQueryKeyPrefix,
          predicate: (query) =>
            isUnlockHiddenKey(query.queryKey) &&
            (mocktailsOnly || !mocktailsOnlyOf(query.queryKey)),
        },
        (entries) =>
          entries && [entry, ...entries.filter((item) => item.ingredientId !== row.ingredientId)],
      );
    },
    // On error too: refetching rather than restoring a snapshot means another
    // hide that succeeded meanwhile is never brought back. Not returned, so the
    // status line and event follow the write, not the refetch.
    onSettled: () => {
      void invalidateUnlockAfterWrite(queryClient);
    },
  });
}
