"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  buildOnlyMyGearToggledEvent,
  createGearSaveQueue,
  fetchUserGear,
  gearKey,
  gearUpdatedEventFor,
  isGearFilterOn,
  saveUserGear,
  type GearSaveQueue,
  type OnlyMyGearSurface,
  type UserGear,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/auth/use-session";
import { drinkIdeasQueryKeyPrefix } from "@/drink-ideas/query-keys";
import { track } from "@/analytics/posthog-client";
import { isBrowserOffline } from "@/offline/offline-guard";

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
 * What a gear aware list needs (spec 0075 AC-12, AC-13): the key part, whether
 * to pass `use_gear` (always in step with the key, so an optimistic change
 * never fetches gear under the "off" key), whether the filter is on, and
 * whether the gear query has settled (lists without a server render wait for
 * it; a disabled query, with no session yet, counts as settled).
 */
export function useGearListState() {
  const query = useUserGear();
  const key = gearKey(query.data);
  return {
    gear: query.data,
    gearKey: key,
    useGear: key !== "off",
    filterOn: isGearFilterOn(query.data),
    settled: !(query.isPending && query.fetchStatus !== "idle"),
  };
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
    onSaved: (saved, previous) => {
      queryClient.setQueryData(gearQueryKey, saved);
      // AC-16: once per settled save, only when tools or glassware changed.
      // track() is a no op before consent and in mocktails mode.
      const event = gearUpdatedEventFor(previous, saved);
      if (event) track(event.name, event.properties);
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
  /**
   * Turns `only_my_gear` on or off, saved at once (AC-8, AC-18), and records
   * which control did it (AC-16).
   */
  readonly setOnlyMyGear: (enabled: boolean, surface: OnlyMyGearSurface) => void;
  /** The last settled save failed; the UI has rolled back (AC-18). */
  readonly failed: boolean;
}

export function useGearEditor(): GearEditor {
  const queryClient = useQueryClient();
  const queue = queueFor(queryClient);
  const failed = useSyncExternalStore(queue.subscribe, queue.failed, () => false);

  const change = useCallback(
    (update: (gear: UserGear) => UserGear, immediate = false) => {
      // Spec 0086 AC-10: no gear save starts or queues while offline.
      if (isBrowserOffline()) return;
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
    (enabled: boolean, surface: OnlyMyGearSurface) => {
      if (isBrowserOffline()) return;
      change((gear) => ({ ...gear, onlyMyGear: enabled }), true);
      const event = buildOnlyMyGearToggledEvent({ enabled, surface });
      track(event.name, event.properties);
    },
    [change],
  );

  return { change, setOnlyMyGear, failed };
}
