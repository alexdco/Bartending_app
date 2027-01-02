import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  plainShoppingListItem,
  addShoppingListItem,
  buyShoppingListItem,
  removeShoppingListItem,
  type ShoppingListItem,
} from "@bartendingapp/shared";
import { useActiveLocale } from "@/i18n";
import { supabase } from "@/lib/supabase";
import { onlineOnly } from "@/offline/online-status";
import { pantryQueryKeyPrefix } from "@/pantry/use-pantry";
import { unlockIngredientsQueryKeyPrefix } from "@/pantry/use-unlock-ingredients";
import { shoppingListQueryKey, shoppingListQueryKeyPrefix } from "./use-shopping-list";
import { useMocktailsQuery } from "@/mocktails/mocktails-context";

interface MutationContext {
  previousItems: ShoppingListItem[] | undefined;
}

export function useAddShoppingListItem() {
  const queryClient = useQueryClient();
  const locale = useActiveLocale();
  const queryKey = shoppingListQueryKey(locale, useMocktailsQuery().mocktailsOnly);

  return useMutation({
    // Spec 0114 AC-9: refused offline, so the optimistic add rolls back.
    mutationFn: ({ ingredientId }: { ingredientId: string; name: string }) =>
      onlineOnly(() => addShoppingListItem(supabase, ingredientId)),
    onMutate: async ({ ingredientId, name }): Promise<MutationContext> => {
      await queryClient.cancelQueries({ queryKey });
      const previousItems = queryClient.getQueryData<ShoppingListItem[]>(queryKey);

      queryClient.setQueryData<ShoppingListItem[]>(queryKey, (current) => {
        const items = current ?? [];
        if (items.some((item) => item.ingredientId === ingredientId)) {
          return items;
        }
        return [...items, plainShoppingListItem(ingredientId, name)];
      });

      return { previousItems };
    },
    onError: (_error, _variables, context) => {
      if (context?.previousItems) {
        queryClient.setQueryData(queryKey, context.previousItems);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: shoppingListQueryKeyPrefix });
      // Spec 0070 AC-9: the ranking shows the on list flag and pantry state.
      queryClient.invalidateQueries({ queryKey: unlockIngredientsQueryKeyPrefix });
    },
  });
}

export function useRemoveShoppingListItem() {
  const queryClient = useQueryClient();
  const locale = useActiveLocale();
  const queryKey = shoppingListQueryKey(locale, useMocktailsQuery().mocktailsOnly);

  return useMutation({
    mutationFn: ({ ingredientId }: { ingredientId: string }) =>
      removeShoppingListItem(supabase, ingredientId),
    onMutate: async ({ ingredientId }): Promise<MutationContext> => {
      await queryClient.cancelQueries({ queryKey });
      const previousItems = queryClient.getQueryData<ShoppingListItem[]>(queryKey);

      queryClient.setQueryData<ShoppingListItem[]>(queryKey, (current) =>
        (current ?? []).filter((item) => item.ingredientId !== ingredientId),
      );

      return { previousItems };
    },
    onError: (_error, _variables, context) => {
      if (context?.previousItems) {
        queryClient.setQueryData(queryKey, context.previousItems);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: shoppingListQueryKeyPrefix });
      // Spec 0070 AC-9: the ranking shows the on list flag and pantry state.
      queryClient.invalidateQueries({ queryKey: unlockIngredientsQueryKeyPrefix });
    },
  });
}

export function useBuyShoppingListItem() {
  const queryClient = useQueryClient();
  const locale = useActiveLocale();
  const queryKey = shoppingListQueryKey(locale, useMocktailsQuery().mocktailsOnly);

  return useMutation({
    mutationFn: ({ ingredientId }: { ingredientId: string }) =>
      buyShoppingListItem(supabase, ingredientId),
    onMutate: async ({ ingredientId }): Promise<MutationContext> => {
      await queryClient.cancelQueries({ queryKey });
      const previousItems = queryClient.getQueryData<ShoppingListItem[]>(queryKey);

      queryClient.setQueryData<ShoppingListItem[]>(queryKey, (current) =>
        (current ?? []).filter((item) => item.ingredientId !== ingredientId),
      );

      return { previousItems };
    },
    onError: (_error, _variables, context) => {
      if (context?.previousItems) {
        queryClient.setQueryData(queryKey, context.previousItems);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: shoppingListQueryKeyPrefix });
      // Spec 0070 AC-9: the ranking shows the on list flag and pantry state.
      queryClient.invalidateQueries({ queryKey: unlockIngredientsQueryKeyPrefix });
      queryClient.invalidateQueries({ queryKey: pantryQueryKeyPrefix });
    },
  });
}
