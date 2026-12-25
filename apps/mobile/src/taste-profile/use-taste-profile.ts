import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  TASTE_SAVE_DEBOUNCE_MS,
  buildTasteProfileResetEvent,
  buildTasteQuizCompletedEvent,
  createSaveQueue,
  deleteTasteProfile,
  fetchTasteProfile,
  saveTasteProfile,
  tasteKey,
  tasteProfileQueryKey,
  tasteProfileUpdatedEventFor,
  type SaveQueue,
  type TasteEventContext,
  type TasteProfile,
  type TasteProfileError,
  type TasteValues,
} from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/auth/use-session";
import { track } from "@/analytics/posthog-client";
import { useMocktailsQuery } from "@/mocktails/mocktails-context";

/** Spec 0081 AC-22: the context every taste event carries on this app. */
export function useTasteEventContext(): TasteEventContext {
  const { mocktailsOnly } = useMocktailsQuery();
  return { platform: "mobile", mocktailsOnly };
}

/**
 * Spec 0081 AC-21: the caller's taste profile, keyed per user. Owner scoped,
 * so it waits for the guest session bootstrap like the pantry and gear.
 * `null` data means the user is confirmed to have no profile.
 */
export function useTasteProfile() {
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  return useQuery({
    queryKey: tasteProfileQueryKey(userId),
    queryFn: async (): Promise<TasteProfile | null> => {
      const result = await fetchTasteProfile(supabase);
      if (!result.ok) throw result.cause ?? new Error(result.error);
      return result.value;
    },
    enabled: userId !== null,
  });
}

export type TasteProfileStatus = "pending" | "error" | "none" | "exists";

/**
 * What every taste aware surface needs: whether a profile exists (never
 * guessed while loading or failed, AC-3, AC-7), and the `tasteKey` for list
 * query keys ("none" until a profile is known, AC-21).
 */
export function useTasteProfileState() {
  const { session, isLoading: sessionLoading } = useSession();
  const query = useTasteProfile();
  const status: TasteProfileStatus = query.isError
    ? "error"
    : query.isSuccess
      ? query.data === null
        ? "none"
        : "exists"
      : "pending";
  return {
    status,
    profile: query.data ?? null,
    tasteKey: tasteKey(query.data),
    /**
     * The profile query finished, either way (or there is no session to
     * read it with). Ranked lists wait for this, so a user with a profile
     * gets one taste ranked fetch, not an untuned one and then a reorder. A
     * failed read counts as settled (ranked as no profile), so a list never
     * hangs on it.
     */
    settled: session === null ? !sessionLoading : status !== "pending",
    retry: () => void query.refetch(),
  };
}

/** After a save, edit, or reset settles: every ranked list refetches (AC-21). */
function invalidateProfile(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ["taste-profile"] });
}

/** AC-3: the first take "Save my tastes". */
export function useSaveFirstTasteProfile() {
  const queryClient = useQueryClient();
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const context = useTasteEventContext();
  return useMutation({
    mutationFn: async (values: TasteValues): Promise<TasteProfile> => {
      const result = await saveTasteProfile(supabase, values);
      if (!result.ok) throw result.cause ?? new Error(result.error);
      return result.value;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(tasteProfileQueryKey(userId), saved);
      invalidateProfile(queryClient);
      // AC-22: once, on the first save.
      const event = buildTasteQuizCompletedEvent(saved.values, context);
      track(event.name, event.properties);
    },
  });
}

/** AC-5: Reset deletes the row; the screen goes back to the first take quiz. */
export function useResetTasteProfile() {
  const queryClient = useQueryClient();
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const context = useTasteEventContext();
  return useMutation({
    mutationFn: async (): Promise<null> => {
      const result = await deleteTasteProfile(supabase);
      if (!result.ok) throw result.cause ?? new Error(result.error);
      return result.value;
    },
    onSuccess: () => {
      queryClient.setQueryData(tasteProfileQueryKey(userId), null);
      invalidateProfile(queryClient);
      const event = buildTasteProfileResetEvent(context);
      track(event.name, event.properties);
    },
  });
}

/**
 * One autosave queue per query client and user, so every taste control on
 * the screen goes through the same serialized, debounced queue (AC-4).
 */
const queues = new WeakMap<QueryClient, Map<string, SaveQueue<TasteProfile>>>();

/**
 * AC-22: the event context for each queue's next settled save. A queue
 * outlives any one render, so the editor hook keeps its entry current.
 */
const queueContexts = new WeakMap<SaveQueue<TasteProfile>, TasteEventContext>();

function setQueueContext(queue: SaveQueue<TasteProfile>, context: TasteEventContext): void {
  queueContexts.set(queue, context);
}

function queueFor(
  queryClient: QueryClient,
  userId: string,
  initialContext: TasteEventContext,
): SaveQueue<TasteProfile> {
  const perUser = queues.get(queryClient) ?? new Map<string, SaveQueue<TasteProfile>>();
  queues.set(queryClient, perUser);
  const existing = perUser.get(userId);
  if (existing) return existing;
  const key = tasteProfileQueryKey(userId);
  const queue: SaveQueue<TasteProfile> = createSaveQueue<TasteProfile, TasteProfileError>({
    save: (profile) => saveTasteProfile(supabase, profile.values),
    onSaved: (saved, previous) => {
      queryClient.setQueryData(key, saved);
      invalidateProfile(queryClient);
      // AC-22: once per settled save, never when nothing changed.
      const event = tasteProfileUpdatedEventFor(
        previous.values,
        saved.values,
        queueContexts.get(queue) ?? initialContext,
      );
      if (event) track(event.name, event.properties);
    },
    onFailed: (confirmed) => {
      queryClient.setQueryData(key, confirmed);
    },
    unknownError: "unknown",
    debounceMs: TASTE_SAVE_DEBOUNCE_MS,
  });
  perUser.set(userId, queue);
  return queue;
}

const noQueue: SaveQueue<TasteProfile> = {
  change: () => undefined,
  failed: () => false,
  subscribe: () => () => undefined,
  dispose: () => undefined,
};

export interface TasteEditor {
  /** Shows `values` at once (optimistic) and queues a debounced save (AC-4). */
  readonly change: (values: TasteValues) => void;
  /** Saves the last attempted values again, at once. */
  readonly retry: () => void;
  /** The last settled save failed and the UI rolled back. */
  readonly failed: boolean;
}

/** AC-4: later edits autosave after 800 ms, roll back on failure. */
export function useTasteEditor(): TasteEditor {
  const queryClient = useQueryClient();
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const context = useTasteEventContext();
  const queue = userId === null ? noQueue : queueFor(queryClient, userId, context);
  const { mocktailsOnly } = context;
  useEffect(() => {
    setQueueContext(queue, { platform: "mobile", mocktailsOnly });
  }, [queue, mocktailsOnly]);
  const failed = useSyncExternalStore(queue.subscribe, queue.failed, () => false);
  const lastAttempted = useRef<TasteValues | null>(null);

  const send = useCallback(
    (values: TasteValues, immediate: boolean) => {
      if (userId === null) return;
      const key = tasteProfileQueryKey(userId);
      const current = queryClient.getQueryData<TasteProfile | null>(key);
      if (!current) return;
      lastAttempted.current = values;
      // A profile refetch landing now would overwrite the optimistic state.
      void queryClient.cancelQueries({ queryKey: key });
      const next: TasteProfile = { ...current, values };
      queryClient.setQueryData(key, next);
      queue.change(current, next, { immediate });
    },
    [queryClient, queue, userId],
  );

  const change = useCallback((values: TasteValues) => send(values, false), [send]);
  const retry = useCallback(() => {
    if (lastAttempted.current) send(lastAttempted.current, true);
  }, [send]);

  return { change, retry, failed };
}
