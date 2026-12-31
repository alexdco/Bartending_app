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
  addRecipeToCollection,
  buildCollectionCopiedEvent,
  buildCollectionCreatedEvent,
  buildCollectionRecipeAddedEvent,
  buildCollectionSharedEvent,
  copySharedCollection,
  createCollection,
  deleteCollection,
  fetchCollection,
  fetchCollectionIdsForRecipe,
  fetchCollectionRecipes,
  fetchCollections,
  fetchFavoritesSummary,
  fetchSharedCollection,
  fetchSharedCollectionRecipes,
  removeRecipeFromCollection,
  renameCollection,
  setCollectionSharing,
  type Collection,
  type CollectionRecipeAddedSource,
  type CollectionResult,
  type Locale,
  type RecipeSearchResult,
  type SharingAction,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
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

export function collectionRecipesQueryKeyPrefix(id: string) {
  return ["collection", id, "recipes"] as const;
}

export function collectionRecipesQueryKey(id: string, locale: Locale, mocktailsOnly: boolean) {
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
export function useCollections({ enabled = true }: { enabled?: boolean } = {}) {
  const { session } = useSession();
  const { mocktailsOnly, ready } = useMocktailsQuery();
  return useQuery({
    queryKey: collectionsQueryKey(mocktailsOnly),
    queryFn: () => fetchCollections(supabase, { mocktailsOnly }),
    enabled: session !== null && ready && enabled,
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

/** AC-5, AC-6: a collection's visible drinks in the owner's manual order (spec 0112), paged like Favorites. */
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
    onSuccess: (result) => {
      if (result.ok) {
        const event = buildCollectionCreatedEvent();
        track(event.name, event.properties);
      }
    },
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

export type RecipePages = InfiniteData<RecipeSearchResult[], number>;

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

function recipeCollectionIdsQueryKey(recipeId: string) {
  return ["collections", "recipe", recipeId] as const;
}

/** AC-4: ids of the user's collections holding this recipe (the chooser's ticks). */
export function useCollectionIdsForRecipe(recipeId: string, enabled: boolean) {
  const { session } = useSession();
  return useQuery({
    queryKey: recipeCollectionIdsQueryKey(recipeId),
    queryFn: () => fetchCollectionIdsForRecipe(supabase, recipeId),
    enabled: session !== null && enabled,
  });
}

export interface ToggleCollectionRecipeInput {
  readonly collectionId: string;
  readonly add: boolean;
  /** AC-14: where an add came from; defaults to a tick in the chooser. */
  readonly source?: CollectionRecipeAddedSource;
}

/**
 * AC-4: an optimistic tick or untick in the chooser. A failed write puts the
 * tick back; the caller shows the message from the result.
 */
export function useToggleCollectionRecipe(recipeId: string) {
  const queryClient = useQueryClient();
  const key = recipeCollectionIdsQueryKey(recipeId);

  const setTicked = (collectionId: string, ticked: boolean) =>
    queryClient.setQueryData<string[]>(key, (current = []) =>
      ticked
        ? current.includes(collectionId)
          ? current
          : [...current, collectionId]
        : current.filter((existing) => existing !== collectionId),
    );

  return useMutation({
    mutationFn: async ({ collectionId, add }: ToggleCollectionRecipeInput) =>
      reportUnknown(
        add
          ? await addRecipeToCollection(supabase, collectionId, recipeId)
          : await removeRecipeFromCollection(supabase, collectionId, recipeId),
      ),
    onMutate: async ({ collectionId, add }) => {
      await queryClient.cancelQueries({ queryKey: key });
      setTicked(collectionId, add);
    },
    onSuccess: (result, { collectionId, add, source = "recipe_page" }) => {
      if (!result.ok) {
        setTicked(collectionId, !add);
      } else if (add) {
        const event = buildCollectionRecipeAddedEvent({ source });
        track(event.name, event.properties);
      }
    },
    onError: (_error, { collectionId, add }) => setTicked(collectionId, !add),
    onSettled: (_result, _error, { collectionId }) => {
      queryClient.invalidateQueries({ queryKey: collectionsQueryKeyPrefix });
      queryClient.invalidateQueries({ queryKey: ["collection", collectionId] });
    },
  });
}

/**
 * AC-7: enable, disable, or reset the share link. On success the new token
 * goes straight into the collection's cache, so the link shown is the live one.
 */
export function useSetCollectionSharing(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id },
    mutationFn: async (action: SharingAction) =>
      reportUnknown(await setCollectionSharing(supabase, id, action)),
    onSuccess: (result, action) => {
      if (result.ok) {
        queryClient.setQueryData<Collection | null>(collectionQueryKey(id), (current) =>
          current == null ? current : { ...current, shareToken: result.value },
        );
        if (action !== "disable") {
          const event = buildCollectionSharedEvent({ action });
          track(event.name, event.properties);
        }
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: collectionQueryKey(id) });
      queryClient.invalidateQueries({ queryKey: collectionsQueryKeyPrefix });
    },
  });
}

// Shared page (AC-8 to AC-10) ---------------------------------------------------------
//
// Read with the viewer's session (the guest bootstrap gives every visitor
// one), so owned_collection_id tells the owner apart. Keys start with
// "shared-collection" so an owner's edits never touch a visitor's cache.

function sharedCollectionQueryKey(token: string) {
  return ["shared-collection", token] as const;
}

/** AC-8, AC-9, AC-10: null when the link stopped working since the server render. */
export function useSharedCollection(token: string) {
  const { session } = useSession();
  return useQuery({
    queryKey: sharedCollectionQueryKey(token),
    queryFn: () => fetchSharedCollection(supabase, token),
    enabled: session !== null,
  });
}

/** AC-6, AC-8: the shared drinks under the viewer's mocktails mode, in the owner's manual order (spec 0112). */
export function useSharedCollectionRecipes(token: string, enabled: boolean) {
  const { session } = useSession();
  const locale = useLocale() as Locale;
  const { mocktailsOnly, ready } = useMocktailsQuery();
  return useInfiniteQuery({
    queryKey: [...sharedCollectionQueryKey(token), "recipes", locale, { mocktailsOnly }] as const,
    queryFn: ({ pageParam }) =>
      fetchSharedCollectionRecipes(supabase, token, {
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

/** AC-10: copies every stored drink into a new collection of the viewer's. */
export function useCopySharedCollection(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => reportUnknown(await copySharedCollection(supabase, token)),
    onSuccess: (result) => {
      if (result.ok) {
        const event = buildCollectionCopiedEvent({ recipe_count: result.value.copiedCount });
        track(event.name, event.properties);
      }
      if (!result.ok && result.error === "not_found") {
        // The link died since the page loaded: refetching shows the AC-9 message.
        queryClient.invalidateQueries({ queryKey: sharedCollectionQueryKey(token) });
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: collectionsQueryKeyPrefix }),
  });
}
