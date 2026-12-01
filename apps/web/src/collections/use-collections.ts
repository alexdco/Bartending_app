"use client";

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { useLocale } from "next-intl";
import {
  COLLECTION_PAGE_SIZE,
  createCollection,
  deleteCollection,
  fetchCollection,
  fetchCollectionRecipes,
  fetchCollections,
  fetchFavoritesSummary,
  removeRecipeFromCollection,
  renameCollection,
  type Collection,
  type CollectionResult,
  type Locale,
  type RecipeSearchResult,
} from "@bartendingapp/shared";
import { useSession } from "@/auth/use-session";
import { supabase } from "@/lib/supabase";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";

// Spec 0073: every collection key starts with "collections" or
// "collection", so one write invalidates the list and the page it touched.
// The Favorites summary lives under "favorites" so the heart's own
// invalidation refreshes it too. Owner scoped queries wait for the session.

export const collectionsQueryKeyPrefix = ["collections"] as const;

export function collectionsQueryKey(mocktailsOnly: boolean) {
  return ["collections", "list", { mocktailsOnly }] as const;
}

export function collectionQueryKey(id: string) {
  return ["collection", id] as const;
}

function collectionRecipesQueryKeyPrefix(id: string) {
  return ["collection", id, "recipes"] as const;
}

function collectionRecipesQueryKey(id: string, locale: Locale, mocktailsOnly: boolean) {
  return [...collectionRecipesQueryKeyPrefix(id), locale, { mocktailsOnly }] as const;
}

/** Wraps an unexpected failure for the console; expected ones are shown inline. */
export function reportUnknown<T>(result: CollectionResult<T>): CollectionResult<T> {
  if (!result.ok && result.error === "unknown") {
    console.error("Collection write failed", result.cause);
  }
  return result;
}

/** AC-1, AC-6: the Saved list rows, visible counts and covers under the mocktails mode. */
export function useCollections() {
  const { session } = useSession();
  const { mocktailsOnly, ready } = useMocktailsQuery();
  return useQuery({
    queryKey: collectionsQueryKey(mocktailsOnly),
    queryFn: () => fetchCollections(supabase, { mocktailsOnly }),
    enabled: session !== null && ready,
  });
}

/** AC-1, AC-6: the pinned Favorites row. */
export function useFavoritesSummary() {
  const { session } = useSession();
  const { mocktailsOnly, ready } = useMocktailsQuery();
  return useQuery({
    queryKey: ["favorites", "summary", { mocktailsOnly }] as const,
    queryFn: () => fetchFavoritesSummary(supabase, { mocktailsOnly }),
    enabled: session !== null && ready,
  });
}

/** AC-5: one of the caller's collections; data is null when it isn't available. */
export function useCollection(id: string) {
  const { session } = useSession();
  return useQuery({
    queryKey: collectionQueryKey(id),
    queryFn: () => fetchCollection(supabase, id),
    enabled: session !== null,
  });
}

/** AC-5, AC-6: a collection's visible drinks, newest added first, paged like Favorites. */
export function useCollectionRecipes(id: string, enabled: boolean) {
  const { session } = useSession();
  const locale = useLocale() as Locale;
  const { mocktailsOnly, ready } = useMocktailsQuery();
  return useInfiniteQuery({
    queryKey: collectionRecipesQueryKey(id, locale, mocktailsOnly),
    queryFn: ({ pageParam }) =>
      fetchCollectionRecipes(supabase, id, {
        pageLimit: COLLECTION_PAGE_SIZE,
        pageOffset: pageParam,
        locale,
        mocktailsOnly,
      }),
    enabled: session !== null && ready && enabled,
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length < COLLECTION_PAGE_SIZE ? undefined : allPages.length * COLLECTION_PAGE_SIZE,
  });
}

/** AC-2: resolves to the explicit result; the caller shows its error inline. */
export function useCreateCollection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => reportUnknown(await createCollection(supabase, name)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: collectionsQueryKeyPrefix }),
  });
}

/** AC-3: on failure the old name stays (nothing was changed in the cache). */
export function useRenameCollection(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id },
    mutationFn: async (name: string) => reportUnknown(await renameCollection(supabase, id, name)),
    onSuccess: (result, name) => {
      if (result.ok) {
        queryClient.setQueryData<Collection | null>(collectionQueryKey(id), (current) =>
          current == null ? current : { ...current, name },
        );
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: collectionQueryKey(id) });
      queryClient.invalidateQueries({ queryKey: collectionsQueryKeyPrefix });
    },
  });
}

/** AC-3: the caller navigates back to Saved on success. */
export function useDeleteCollection(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id },
    mutationFn: async () => reportUnknown(await deleteCollection(supabase, id)),
    onSuccess: (result) => {
      if (result.ok) {
        queryClient.removeQueries({ queryKey: collectionQueryKey(id) });
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: collectionsQueryKeyPrefix }),
  });
}

type RecipePages = InfiniteData<RecipeSearchResult[], number>;

/** AC-5: optimistic remove; a failure puts the card back. */
export function useRemoveCollectionRecipe(id: string) {
  const queryClient = useQueryClient();
  const prefix = collectionRecipesQueryKeyPrefix(id);
  return useMutation({
    scope: { id },
    mutationFn: async (recipe: RecipeSearchResult) =>
      reportUnknown(await removeRecipeFromCollection(supabase, id, recipe.id)),
    onMutate: async (recipe) => {
      await queryClient.cancelQueries({ queryKey: prefix });
      const previous = queryClient.getQueriesData<RecipePages>({ queryKey: prefix });
      queryClient.setQueriesData<RecipePages>({ queryKey: prefix }, (current) =>
        current === undefined
          ? current
          : {
              ...current,
              pages: current.pages.map((page) => page.filter((item) => item.id !== recipe.id)),
            },
      );
      return { previous };
    },
    onSuccess: (result, _recipe, context) => {
      if (!result.ok) {
        context?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data));
      }
    },
    onError: (_error, _recipe, context) => {
      context?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: prefix });
      queryClient.invalidateQueries({ queryKey: collectionsQueryKeyPrefix });
    },
  });
}
