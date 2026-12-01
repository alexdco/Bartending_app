"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchUserGear,
  saveUserGear,
  type UserGear,
  type UserGearPatch,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/auth/use-session";
import { drinkIdeasQueryKeyPrefix } from "@/drink-ideas/use-drink-ideas";

/** Spec 0075: the caller's gear. One row per user, owner only under RLS. */
export const gearQueryKey = ["gear"] as const;
const recipeSearchQueryKeyPrefix = ["recipes", "search"] as const;

/**
 * Gear rows are owner scoped, so the query waits for the guest session
 * bootstrap, like the pantry. Data stays undefined while loading, which
 * every list reads as gear "off" (AC-13).
 */
export function useUserGear() {
  const { session } = useSession();
  return useQuery({
    queryKey: gearQueryKey,
    queryFn: async (): Promise<UserGear> => {
      const result = await fetchUserGear(supabase);
      if (!result.ok) throw result.cause ?? new Error(result.error);
      return result.value;
    },
    enabled: session !== null,
  });
}

interface SaveContext {
  readonly previous: UserGear | undefined;
}

/**
 * Optimistic gear save: the UI changes at once and rolls back on failure
 * (AC-18). Saving invalidates gear, search, and drink ideas so no list keeps
 * stale labels (AC-13).
 */
export function useSaveGear() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (patch: UserGearPatch): Promise<UserGear> => {
      const result = await saveUserGear(supabase, patch);
      if (!result.ok) throw result.cause ?? new Error(result.error);
      return result.value;
    },
    onMutate: async (patch): Promise<SaveContext> => {
      await queryClient.cancelQueries({ queryKey: gearQueryKey });
      const previous = queryClient.getQueryData<UserGear>(gearQueryKey);
      if (previous) {
        queryClient.setQueryData<UserGear>(gearQueryKey, { ...previous, ...patch });
      }
      return { previous };
    },
    onError: (_error, _patch, context) => {
      if (context?.previous) {
        queryClient.setQueryData(gearQueryKey, context.previous);
      }
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(gearQueryKey, saved);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: gearQueryKey });
      queryClient.invalidateQueries({ queryKey: recipeSearchQueryKeyPrefix });
      queryClient.invalidateQueries({ queryKey: drinkIdeasQueryKeyPrefix });
    },
  });
}
