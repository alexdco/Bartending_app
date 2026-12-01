"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  createGearSaveQueue,
  fetchUserGear,
  saveUserGear,
  type GearSaveQueue,
  type UserGear,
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

/**
 * One save queue per query client, so My gear, the filter chip, and the
 * empty state button all go through the same serialized queue (AC-18).
 */
const queues = new WeakMap<QueryClient, GearSaveQueue>();

function queueFor(queryClient: QueryClient): GearSaveQueue {
  const existing = queues.get(queryClient);
  if (existing) return existing;
  const queue = createGearSaveQueue({
    save: (patch) => saveUserGear(supabase, patch),
    onSaved: (saved) => {
      queryClient.setQueryData(gearQueryKey, saved);
      // AC-13: no list keeps stale labels or filtering.
      void queryClient.invalidateQueries({ queryKey: recipeSearchQueryKeyPrefix });
      void queryClient.invalidateQueries({ queryKey: drinkIdeasQueryKeyPrefix });
    },
    onFailed: (confirmed) => {
      queryClient.setQueryData(gearQueryKey, confirmed);
    },
  });
  queues.set(queryClient, queue);
  return queue;
}

export interface GearEditor {
  /**
   * Applies `update` to the current gear at once (optimistic) and queues the
   * save. Checkbox changes are debounced; pass `immediate` for the toggle.
   */
  readonly change: (update: (gear: UserGear) => UserGear, immediate?: boolean) => void;
  /** Turns `only_my_gear` on or off, saved at once (AC-8, AC-18). */
  readonly setOnlyMyGear: (enabled: boolean) => void;
  /** The last settled save failed; the UI has rolled back (AC-18). */
  readonly failed: boolean;
}

export function useGearEditor(): GearEditor {
  const queryClient = useQueryClient();
  const queue = queueFor(queryClient);
  const failed = useSyncExternalStore(queue.subscribe, queue.failed, () => false);

  const change = useCallback(
    (update: (gear: UserGear) => UserGear, immediate = false) => {
      const current = queryClient.getQueryData<UserGear>(gearQueryKey);
      if (!current) return;
      const next = update(current);
      // A gear refetch landing now would overwrite the optimistic state.
      void queryClient.cancelQueries({ queryKey: gearQueryKey });
      queryClient.setQueryData(gearQueryKey, next);
      queue.change(current, next, { immediate });
    },
    [queryClient, queue],
  );

  const setOnlyMyGear = useCallback(
    (enabled: boolean) => change((gear) => ({ ...gear, onlyMyGear: enabled }), true),
    [change],
  );

  return { change, setOnlyMyGear, failed };
}
