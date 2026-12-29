import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  buildCreatorPageVisibilityChangedEvent,
  CREATOR_RECIPES_PAGE_SIZE,
  creatorPageQueryKey,
  creatorQueryKeyPrefix,
  creatorRecipesQueryKey,
  fetchCreatorPage,
  fetchCreatorRecipes,
  fetchMyCreatorPage,
  myCreatorPageQueryKey,
  setCreatorPageHidden,
  type CreatorPage,
  type CreatorPageError,
  type CreatorRecipe,
  type MyCreatorPage,
  type SetCreatorPageHiddenError,
} from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";
import { useSession } from "@/auth/use-session";
import { useActiveLocale } from "@/i18n";
import { supabase } from "@/lib/supabase";
import { useMocktailsQuery } from "@/mocktails/mocktails-context";

// Spec 0110 on mobile: the same RPCs, query keys, and rules as web. A failed
// load throws (TanStack keeps the error and offers Retry); not found is
// data, `null`, never an error.

export class CreatorLoadError extends Error {
  constructor(readonly kind: Exclude<CreatorPageError, "not_found">) {
    super(`creator page load failed: ${kind}`);
  }
}

export class CreatorSaveError extends Error {
  constructor(readonly kind: SetCreatorPageHiddenError) {
    super(`creator page save failed: ${kind}`);
  }
}

/** The recipe detail queries carry the credit link (spec 0110 query keys). */
const RECIPE_DETAIL_KEY = ["recipes", "detail"] as const;

/**
 * The page row. `filtered` follows mocktails mode (AC-10): it waits until the
 * mode is known, so the header never shows unfiltered numbers in the mode.
 */
export function useCreatorPage(publicId: string, { filtered }: { filtered: boolean }) {
  const { mocktailsOnly, ready } = useMocktailsQuery();
  const applied = filtered && mocktailsOnly;
  return useQuery({
    queryKey: creatorPageQueryKey(publicId, applied),
    queryFn: async (): Promise<CreatorPage | null> => {
      const result = await fetchCreatorPage(supabase, publicId, applied);
      if (result.ok) return result.value;
      if (result.error === "not_found") return null;
      throw new CreatorLoadError(result.error);
    },
    enabled: filtered ? ready : true,
  });
}

/** AC-2, AC-10: the creator's recipes, newest first, under mocktails mode. */
export function useCreatorRecipes(publicId: string, enabled: boolean) {
  const locale = useActiveLocale();
  const { mocktailsOnly, ready } = useMocktailsQuery();
  const query = useInfiniteQuery({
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
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length < CREATOR_RECIPES_PAGE_SIZE
        ? undefined
        : allPages.reduce((total, page) => total + page.length, 0),
    enabled: enabled && ready,
  });
  return { ...query, mocktailsOnly };
}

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

/**
 * AC-5, AC-18: the Show or Hide switch. Flips the cached row at once and
 * rolls it back when the save fails; once it settles, every creator query
 * and every recipe detail (its credit link) refetches.
 */
export function useSetCreatorPageHidden() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (hidden: boolean) => {
      const result = await setCreatorPageHidden(supabase, hidden);
      if (!result.ok) throw new CreatorSaveError(result.error);
      return result.hidden;
    },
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
      void queryClient.invalidateQueries({ queryKey: RECIPE_DETAIL_KEY });
    },
  });
}
