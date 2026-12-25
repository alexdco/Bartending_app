"use client";

import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import {
  buildHomemadeBatchSavedEvent,
  buildHomemadeBatchUntrackedEvent,
  deleteHomemadeBatch,
  setHomemadeBatch,
  withSyrupBatch,
  type HomemadeBatch,
  type HomemadeBatchError,
  type PantryItem,
  type SyrupKind,
  type SyrupVariant,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { track } from "@/analytics/posthog-client";
import { offlineGuarded, whenOnline } from "@/offline/offline-guard";
import { pantryQueryKeyPrefix } from "./use-pantry";

/** Thrown at the hook edge so TanStack rolls back; the message is the shared error key. */
const writeError = (key: HomemadeBatchError): Error => new Error(key);

export type BatchAction = "set" | "edit" | "fresh_batch";
export type BatchSurface = "row" | "banner";

export interface SetBatchVariables {
  readonly ingredientId: string;
  readonly kind: SyrupKind;
  readonly madeOn: string;
  readonly variant: SyrupVariant;
  readonly action: BatchAction;
  readonly surface: BatchSurface;
}

export interface DeleteBatchVariables {
  readonly ingredientId: string;
  readonly kind: SyrupKind;
}

interface Snapshot {
  readonly previous: readonly (readonly [QueryKey, PantryItem[] | undefined])[];
}

/**
 * Spec 0082: patch only the one row's batch in every cached pantry key (both
 * modes, every locale), roll back on error, and refetch only the pantry.
 * Drink ideas, recommendations, and unlocks are untouched (AC-9).
 */
function useOptimisticBatch() {
  const queryClient = useQueryClient();

  return {
    async apply(ingredientId: string, batch: HomemadeBatch | null): Promise<Snapshot> {
      await queryClient.cancelQueries({ queryKey: pantryQueryKeyPrefix });
      const previous = queryClient.getQueriesData<PantryItem[]>({ queryKey: pantryQueryKeyPrefix });
      queryClient.setQueriesData<PantryItem[]>({ queryKey: pantryQueryKeyPrefix }, (current) =>
        current ? withSyrupBatch(current, ingredientId, batch) : current,
      );
      return { previous };
    },
    rollback(snapshot: Snapshot | undefined) {
      snapshot?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    settle() {
      return queryClient.invalidateQueries({ queryKey: pantryQueryKeyPrefix });
    },
  };
}

export function useSetHomemadeBatch() {
  const optimistic = useOptimisticBatch();

  return useMutation({
    ...offlineGuarded,
    mutationFn: ({ ingredientId, madeOn, variant }: SetBatchVariables) =>
      whenOnline(async () => {
        const result = await setHomemadeBatch(supabase, { ingredientId, madeOn, variant });
        if (!result.ok) throw writeError(result.error);
      }),
    onMutate: ({ ingredientId, madeOn, variant }) =>
      optimistic.apply(ingredientId, { madeOn, variant }),
    onError: (_error, _variables, snapshot) => optimistic.rollback(snapshot),
    // Spec 0082 AC-16: hook level, so it fires for every save, banner taps included.
    onSuccess: (_data, { kind, variant, action, surface }) => {
      const event = buildHomemadeBatchSavedEvent({
        kind,
        variant,
        action,
        surface,
        platform: "web",
      });
      track(event.name, event.properties);
    },
    onSettled: () => optimistic.settle(),
  });
}

export function useDeleteHomemadeBatch() {
  const optimistic = useOptimisticBatch();

  return useMutation({
    ...offlineGuarded,
    mutationFn: ({ ingredientId }: DeleteBatchVariables) =>
      whenOnline(async () => {
        const result = await deleteHomemadeBatch(supabase, ingredientId);
        if (!result.ok) throw writeError(result.error);
      }),
    onMutate: ({ ingredientId }) => optimistic.apply(ingredientId, null),
    onError: (_error, _variables, snapshot) => optimistic.rollback(snapshot),
    onSuccess: (_data, { kind }) => {
      const event = buildHomemadeBatchUntrackedEvent({ kind, platform: "web" });
      track(event.name, event.properties);
    },
    onSettled: () => optimistic.settle(),
  });
}
