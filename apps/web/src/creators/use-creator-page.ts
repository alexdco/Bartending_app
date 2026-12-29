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
  buildCreatorPageVisibilityChangedEvent,
  CREATOR_RECIPES_PAGE_SIZE,
  creatorPageQueryKey,
  creatorQueryKeyPrefix,
  creatorRecipesQueryKey,
  fetchCreatorPage,
  fetchCreatorRecipes,
  fetchMyCreatorPage,
  fetchRecipeCreatorPublicId,
  myCreatorPageQueryKey,
  setCreatorPageHidden,
  type CreatorPage,
  type CreatorPageError,
  type CreatorRecipe,
  type Locale,
  type MyCreatorPage,
  type SetCreatorPageHiddenError,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { useSession } from "@/auth/use-session";
import { supabase } from "@/lib/supabase";
import { offlineGuarded, whenOnline } from "@/offline/offline-guard";

// Spec 0110: the creator page reads, with the viewer's browser session so a
// block or the owner's preview applies. A failed load throws (TanStack keeps
// the error and offers Retry); not found is data, `null`, never an error.

export class CreatorLoadError extends Error {
  constructor(readonly kind: Exclude<CreatorPageError, "not_found">) {
    super(`creator page load failed: ${kind}`);
  }
}

/**
 * The page row. The unfiltered row (mocktailsOnly false) starts from the
 * server copy; the filtered one (AC-10) has no initial data, so it shows its
 * loading state instead of the unfiltered numbers.
 */
export function useCreatorPage(
  publicId: string,
  {
    mocktailsOnly = false,
    initialPage,
    enabled = true,
  }: { mocktailsOnly?: boolean; initialPage?: CreatorPage | null; enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: creatorPageQueryKey(publicId, mocktailsOnly),
    queryFn: async (): Promise<CreatorPage | null> => {
      const result = await fetchCreatorPage(supabase, publicId, mocktailsOnly);
      if (result.ok) return result.value;
      if (result.error === "not_found") return null;
      throw new CreatorLoadError(result.error);
    },
    initialData: mocktailsOnly ? undefined : initialPage,
    // The server copy is fresh; refetch on the client only when it is stale.
    staleTime: 30_000,
    enabled,
  });
}

export function useCreatorRecipes(
  publicId: string,
  {
    mocktailsOnly,
    initialRecipes,
    enabled,
  }: {
    mocktailsOnly: boolean;
    initialRecipes: readonly CreatorRecipe[] | undefined;
    enabled: boolean;
  },
) {
  const locale = useLocale() as Locale;
  const seed = mocktailsOnly ? undefined : initialRecipes;
  return useInfiniteQuery({
    queryKey: creatorRecipesQueryKey(publicId, locale, mocktailsOnly),
    queryFn: async ({ pageParam }): Promise<readonly CreatorRecipe[]> => {
      const result = await fetchCreatorRecipes(supabase, {
        publicId,
        locale,
        offset: pageParam,
        mocktailsOnly,
      });
      if (result.ok) return result.value;
      throw new CreatorLoadError(result.error === "not_found" ? "unknown" : result.error);
    },
    initialPageParam: 0,
    // AC-2: Load more hides once a page comes back short.
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length < CREATOR_RECIPES_PAGE_SIZE
        ? undefined
        : allPages.reduce((total, page) => total + page.length, 0),
    initialData: seed
      ? ({ pages: [seed], pageParams: [0] } satisfies InfiniteData<
          readonly CreatorRecipe[],
          number
        >)
      : undefined,
    staleTime: 30_000,
    enabled,
  });
}

/**
 * AC-4, AC-11: the credit link for this viewer. The recipe page is server
 * rendered as a guest, so its id is the starting value and the browser asks
 * again with the viewer's session (a block turns the link back to text).
 */
export function useRecipeCreatorPublicId(
  recipeId: string,
  serverPublicId: string | null,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["recipe-detail", recipeId, "creator"] as const,
    queryFn: async (): Promise<string | null> => {
      const result = await fetchRecipeCreatorPublicId(supabase, recipeId);
      if (result.ok) return result.value;
      throw new CreatorLoadError(result.error === "not_found" ? "unknown" : result.error);
    },
    placeholderData: serverPublicId,
    enabled,
  });
}

/** Every credit link query (spec 0110 query keys): a hide or show refreshes them. */
const RECIPE_CREDIT_KEY = ["recipe-detail"] as const;

/** AC-7: the signed in person's own page, or null when they have none. */
export function useMyCreatorPage() {
  const { isLinked } = useSession();
  return useQuery({
    queryKey: myCreatorPageQueryKey,
    queryFn: async (): Promise<MyCreatorPage | null> => {
      const result = await fetchMyCreatorPage(supabase);
      if (result.ok) return result.value;
      throw new CreatorLoadError(result.error === "not_found" ? "unknown" : result.error);
    },
    enabled: isLinked,
  });
}

export class CreatorSaveError extends Error {
  constructor(readonly kind: SetCreatorPageHiddenError) {
    super(`creator page save failed: ${kind}`);
  }
}

/**
 * AC-5, AC-18: the Show or Hide switch. Flips the cached row at once and
 * rolls it back when the save fails; once it settles, every creator query
 * and every credit link refetches.
 */
export function useSetCreatorPageHidden() {
  const queryClient = useQueryClient();

  return useMutation({
    ...offlineGuarded,
    mutationFn: (hidden: boolean) =>
      whenOnline(async () => {
        const result = await setCreatorPageHidden(supabase, hidden);
        if (!result.ok) throw new CreatorSaveError(result.error);
        return result.hidden;
      }),
    onMutate: async (hidden: boolean) => {
      await queryClient.cancelQueries({ queryKey: myCreatorPageQueryKey });
      const previous = queryClient.getQueryData<MyCreatorPage | null>(myCreatorPageQueryKey);
      queryClient.setQueryData<MyCreatorPage | null>(
        myCreatorPageQueryKey,
        (current) => current && { ...current, hidden },
      );
      return { previous };
    },
    onSuccess: (hidden: boolean) => {
      // AC-17: after a successful save only, with no name or id.
      const event = buildCreatorPageVisibilityChangedEvent({ hidden });
      track(event.name, event.properties);
    },
    onError: (_error, _hidden, context) => {
      queryClient.setQueryData(myCreatorPageQueryKey, context?.previous ?? null);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: creatorQueryKeyPrefix });
      void queryClient.invalidateQueries({ queryKey: RECIPE_CREDIT_KEY });
    },
  });
}
