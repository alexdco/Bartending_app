"use client";

import { useRef, useState } from "react";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import {
  COLLECTION_ORDER_PAGE_LIMIT,
  COLLECTION_PAGE_SIZE,
  beforeRecipeIdFor,
  fetchCollectionRecipes,
  moveCollectionRecipe,
  moveListItem,
  type Locale,
  type RecipeSearchResult,
} from "@bartendingapp/shared";
import { useSession } from "@/auth/use-session";
import { supabase } from "@/lib/supabase";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";
import { offlineGuarded, whenOnline } from "@/offline/offline-guard";
import {
  collectionQueryKey,
  collectionRecipesQueryKey,
  collectionRecipesQueryKeyPrefix,
  collectionsQueryKeyPrefix,
  reportUnknown,
  type RecipePages,
} from "./use-collections";

// Spec 0112: Reorder mode. The whole visible list loads in one call into its
// own cache entry, moves rewrite that entry at once (before any await, so a
// dropped row never snaps back), and each move saves one at a time in the
// order made. Nothing is restored from a snapshot: when the last pending
// move settles, a failure reloads the list from the server, and the card
// view, Saved, and the collection itself are refreshed whether or not you
// tapped Done.

export type ReorderMethod = "drag" | "buttons";

export function collectionOrderQueryKey(id: string, locale: Locale, mocktailsOnly: boolean) {
  // Its own root, so invalidating ["collection", id] never reloads it mid Reorder.
  return ["collection-order", id, locale, { mocktailsOnly }] as const;
}

function moveMutationKey(id: string) {
  return ["collection-move", id] as const;
}

interface MoveVariables {
  readonly recipe: RecipeSearchResult;
  readonly beforeRecipeId: string | null;
  readonly method: ReorderMethod;
}

export interface SavedMoves {
  readonly drag: number;
  readonly buttons: number;
}

const NO_MOVES: SavedMoves = { drag: 0, buttons: 0 };

/**
 * AC-3, AC-6: the whole visible list, fresh on every entry, never refetched
 * in the background. It waits while moves are still saving (say, after Back
 * and straight back in), so it never loads an order they are about to change;
 * staleTime keeps that wait from refetching after every saved move.
 */
export function useCollectionOrder(id: string) {
  const { session } = useSession();
  const locale = useLocale() as Locale;
  const { mocktailsOnly, ready } = useMocktailsQuery();
  const isSaving = useIsMutating({ mutationKey: moveMutationKey(id) }) > 0;
  return useQuery({
    queryKey: collectionOrderQueryKey(id, locale, mocktailsOnly),
    queryFn: () =>
      fetchCollectionRecipes(supabase, id, {
        pageLimit: COLLECTION_ORDER_PAGE_LIMIT,
        pageOffset: 0,
        locale,
        mocktailsOnly,
      }),
    enabled: session !== null && ready && !isSaving,
    staleTime: Infinity,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
  });
}

export function useCollectionReorder(id: string) {
  const queryClient = useQueryClient();
  const locale = useLocale() as Locale;
  const { mocktailsOnly } = useMocktailsQuery();
  const orderKey = collectionOrderQueryKey(id, locale, mocktailsOnly);
  const mutationKey = moveMutationKey(id);
  const failedSinceSettle = useRef(false);
  // A failure in the burst still saving: a later success in the same burst
  // must not clear its message before it is seen.
  const failedInBurst = useRef(false);
  const [failedDrink, setFailedDrink] = useState<string | null>(null);
  const [savedMoves, setSavedMoves] = useState<SavedMoves>(NO_MOVES);
  const isSaving = useIsMutating({ mutationKey }) > 0;

  const markFailed = (recipe: RecipeSearchResult) => {
    failedSinceSettle.current = true;
    failedInBurst.current = true;
    setFailedDrink(recipe.name);
  };

  const mutation = useMutation({
    ...offlineGuarded,
    mutationKey,
    scope: { id: `collection-move:${id}` },
    mutationFn: ({ recipe, beforeRecipeId }: MoveVariables) =>
      whenOnline(async () =>
        reportUnknown(await moveCollectionRecipe(supabase, id, recipe.id, beforeRecipeId)),
      ),
    onSuccess: (result, { recipe, method }) => {
      if (result.ok) {
        setSavedMoves((current) => ({ ...current, [method]: current[method] + 1 }));
        if (!failedInBurst.current) {
          setFailedDrink(null);
        }
      } else {
        markFailed(recipe);
      }
    },
    onError: (_error, { recipe }) => markFailed(recipe),
    onSettled: () => {
      // This move still counts as pending here, so 1 means it is the last one.
      if (queryClient.isMutating({ mutationKey }) > 1) {
        return;
      }
      failedInBurst.current = false;
      if (failedSinceSettle.current) {
        failedSinceSettle.current = false;
        queryClient.invalidateQueries({ queryKey: orderKey });
      }
      queryClient.invalidateQueries({ queryKey: collectionRecipesQueryKeyPrefix(id) });
      queryClient.invalidateQueries({ queryKey: collectionsQueryKeyPrefix });
      queryClient.invalidateQueries({ queryKey: collectionQueryKey(id), exact: true });
    },
  });

  /**
   * AC-4, AC-5: moves a drink to `toIndex` of the visible list on screen at
   * once and saves it. Returns the new list, or null when nothing moved.
   */
  const move = (
    recipeId: string,
    toIndex: number,
    method: ReorderMethod,
  ): readonly RecipeSearchResult[] | null => {
    const current = queryClient.getQueryData<RecipeSearchResult[]>(orderKey) ?? [];
    const plan = beforeRecipeIdFor(
      current.map((recipe) => recipe.id),
      recipeId,
      toIndex,
    );
    const from = current.findIndex((recipe) => recipe.id === recipeId);
    const recipe = current[from];
    if (plan.kind === "none" || recipe === undefined) {
      return null;
    }
    // Cancelling a failure reload still in flight (or paused offline) puts
    // back the list it was replacing, so the reload is owed again.
    const orderState = queryClient.getQueryState(orderKey);
    if (orderState?.fetchStatus !== "idle" || orderState.isInvalidated) {
      failedSinceSettle.current = true;
    }
    void queryClient.cancelQueries({ queryKey: orderKey });
    const next = moveListItem(current, from, toIndex);
    queryClient.setQueryData<RecipeSearchResult[]>(orderKey, [...next]);
    mutation.mutate({ recipe, beforeRecipeId: plan.beforeRecipeId, method });
    return next;
  };

  /**
   * Done: puts the final order into the card view's first page so it never
   * flashes the old order before its own refetch.
   */
  const writeOrderToCardView = () => {
    const current = queryClient.getQueryData<RecipeSearchResult[]>(orderKey);
    if (current === undefined) {
      return;
    }
    queryClient.setQueryData<RecipePages>(collectionRecipesQueryKey(id, locale, mocktailsOnly), {
      pages: [current.slice(0, COLLECTION_PAGE_SIZE)],
      pageParams: [0],
    });
  };

  return { move, isSaving, failedDrink, savedMoves, writeOrderToCardView };
}
