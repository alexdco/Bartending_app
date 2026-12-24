"use client";

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useLocale } from "next-intl";
import {
  MADE_IT_PAGE_SIZE,
  buildDrinkLoggedEvent,
  buildRecipeNoteSavedEvent,
  checkNoteBody,
  deleteMadeItEntry,
  deleteRecipeNote,
  fetchMadeItEntries,
  fetchMadeItSummary,
  fetchRecipeJournal,
  journalWithEntry,
  journalWithoutEntry,
  localDateString,
  logMake,
  madeItEntriesQueryKey,
  madeItQueryKeyPrefix,
  madeItSummaryQueryKey,
  noteSaveAction,
  recipeJournalQueryKey,
  restoreMadeItEntry,
  saveRecipeNote,
  updateMadeItEntry,
  type EditEntryInput,
  type JournalEntry,
  type DrinkLoggedSource,
  type Locale,
  type RecipeJournal,
  type RecipeJournalResult,
  type RestorableEntry,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { useSession } from "@/auth/use-session";
import { supabase } from "@/lib/supabase";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";

// Spec 0079: the private notes panel and the Made it history. Every read
// waits for the session (guests included). A note save refreshes only its
// recipe's panel; any entry write refreshes that panel and everything under
// "made-it" (the Saved row and the history).

/** Logs an unexpected failure; expected ones are shown inline. */
function reportUnknown<T>(result: RecipeJournalResult<T>): RecipeJournalResult<T> {
  if (!result.ok && result.error === "unknown") {
    console.error("Recipe journal write failed", result.cause);
  }
  return result;
}

function refreshAfterEntryWrite(queryClient: QueryClient, recipeId: string) {
  void queryClient.invalidateQueries({ queryKey: recipeJournalQueryKey(recipeId) });
  void queryClient.invalidateQueries({ queryKey: madeItQueryKeyPrefix });
}

/** AC-1, AC-4: the panel; refetches when the window regains focus (AC-2). */
export function useRecipeJournal(recipeId: string) {
  const { session } = useSession();
  return useQuery({
    queryKey: recipeJournalQueryKey(recipeId),
    queryFn: () => fetchRecipeJournal(supabase, recipeId),
    enabled: session !== null,
    refetchOnWindowFocus: true,
  });
}

export interface SaveNoteInput {
  /** The note before this save, for the analytics action (AC-12). */
  readonly before: string | null;
  readonly text: string;
}

/** AC-2: saves a trimmed note, or deletes it when the text is empty. */
export function useSaveNote(recipeId: string) {
  const queryClient = useQueryClient();
  const key = recipeJournalQueryKey(recipeId);
  return useMutation({
    scope: { id: `note-${recipeId}` },
    mutationFn: async ({ text }: SaveNoteInput): Promise<RecipeJournalResult<string | null>> => {
      const check = checkNoteBody(text);
      if (check.kind === "too_long") {
        return { ok: false, error: "invalid_value" };
      }
      return reportUnknown(
        check.kind === "delete"
          ? await deleteRecipeNote(supabase, recipeId)
          : await saveRecipeNote(supabase, recipeId, check.body),
      );
    },
    onSuccess: (result, { before, text }) => {
      if (!result.ok) {
        return;
      }
      queryClient.setQueryData<RecipeJournal>(key, (current) =>
        current === undefined ? current : { ...current, noteBody: result.value },
      );
      const action = noteSaveAction(before, text.trim());
      if (action !== null) {
        const event = buildRecipeNoteSavedEvent({ action, recipe_id: recipeId });
        track(event.name, event.properties);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** AC-3: one tap, optimistic; a failure takes the entry back out. */
export function useLogMake(recipeId: string, source: DrinkLoggedSource = "recipe_page") {
  const queryClient = useQueryClient();
  const key = recipeJournalQueryKey(recipeId);
  const revert = (id: string) =>
    queryClient.setQueryData<RecipeJournal>(key, (current) =>
      current === undefined ? current : journalWithoutEntry(current, id),
    );
  return useMutation({
    // Spec 0103 AC-13: offline, Log it fails with "Couldn't log {drink}"
    // instead of pausing with the button disabled until the network returns.
    networkMode: "always",
    mutationFn: async (entry: JournalEntry) =>
      reportUnknown(await logMake(supabase, { id: entry.id, recipeId, madeOn: entry.madeOn })),
    onMutate: async (entry) => {
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<RecipeJournal>(key, (current) =>
        current === undefined ? current : journalWithEntry(current, entry),
      );
    },
    onSuccess: (result, entry) => {
      if (!result.ok) {
        revert(entry.id);
        return;
      }
      const event = buildDrinkLoggedEvent({ recipe_id: recipeId, source });
      track(event.name, event.properties);
    },
    onError: (_error, entry) => revert(entry.id),
    onSettled: () => refreshAfterEntryWrite(queryClient, recipeId),
  });
}

/** AC-3: a new entry for device local today, with its own id. */
export function newEntryForToday(now: Date = new Date()): JournalEntry {
  return {
    id: crypto.randomUUID(),
    madeOn: localDateString(now),
    comment: null,
    createdAt: now.toISOString(),
  };
}

export interface EditEntryMutationInput extends EditEntryInput {
  readonly recipeId: string;
}

/** AC-5: not optimistic, so a failure keeps the form open with the typed values. */
export function useEditEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, madeOn, comment }: EditEntryMutationInput) =>
      reportUnknown(await updateMadeItEntry(supabase, { id, madeOn, comment })),
    onSettled: (_result, _error, { recipeId }) => refreshAfterEntryWrite(queryClient, recipeId),
  });
}

/** AC-6: deletes at once and lowers the panel count; a failure puts it back. */
export function useRemoveEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (entry: RestorableEntry) =>
      reportUnknown(await deleteMadeItEntry(supabase, entry.id)),
    onMutate: async (entry) => {
      const key = recipeJournalQueryKey(entry.recipeId);
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<RecipeJournal>(key, (current) =>
        current === undefined ? current : journalWithoutEntry(current, entry.id),
      );
    },
    onSettled: (_result, _error, entry) => refreshAfterEntryWrite(queryClient, entry.recipeId),
  });
}

/** AC-6: Undo puts the same row back. */
export function useRestoreEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (entry: RestorableEntry) =>
      reportUnknown(await restoreMadeItEntry(supabase, entry)),
    onSettled: (_result, _error, entry) => refreshAfterEntryWrite(queryClient, entry.recipeId),
  });
}

/** AC-7, AC-8: the Saved row and the history top line. */
export function useMadeItSummary() {
  const { session } = useSession();
  const { mocktailsOnly, ready } = useMocktailsQuery();
  return useQuery({
    queryKey: madeItSummaryQueryKey(mocktailsOnly),
    queryFn: () => fetchMadeItSummary(supabase, { mocktailsOnly }),
    enabled: session !== null && ready,
  });
}

/** AC-7 to AC-9: the history, paged like Favorites. */
export function useMadeItEntries() {
  const { session } = useSession();
  const locale = useLocale() as Locale;
  const { mocktailsOnly, ready } = useMocktailsQuery();
  return useInfiniteQuery({
    queryKey: madeItEntriesQueryKey(locale, mocktailsOnly),
    queryFn: ({ pageParam }) =>
      fetchMadeItEntries(supabase, {
        pageLimit: MADE_IT_PAGE_SIZE,
        pageOffset: pageParam,
        locale,
        mocktailsOnly,
      }),
    enabled: session !== null && ready,
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length < MADE_IT_PAGE_SIZE ? undefined : allPages.length * MADE_IT_PAGE_SIZE,
  });
}
