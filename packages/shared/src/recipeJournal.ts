// Personal recipe notes and made it log (spec 0079). Every function takes
// the caller's Supabase client; RLS scopes rows to auth.uid(), so no user id
// is ever sent. Reads throw on error (TanStack Query surfaces them); writes
// return explicit results so the UI can name each expected failure inline.
// Spec: docs/specs/0079-recipe-notes-made-it-log/index.md

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { FAVORITES_PAGE_SIZE } from "./favorites";
import { charLength } from "./learnArticles";
import { DEFAULT_LOCALE, type Locale } from "./locale";

type Client = SupabaseClient<Database>;

// Limits ---------------------------------------------------------------------------
// Each matches a check or trigger in
// supabase/migrations/20261202160000_recipe_notes_made_it_log.sql.

/** AC-2, AC-11: note body length, after trimming. */
export const NOTE_BODY_MAX = 1000;
/** AC-5, AC-11: entry comment length, after trimming. */
export const COMMENT_MAX = 140;
/** AC-5, AC-11: the earliest `made_on` (made_it_entries_made_on_min_check). */
export const MADE_ON_MIN = "2000-01-01";
/** AC-3, AC-11: makes per user, recipe, and day (made_it_entries_enforce_rules). */
export const MADE_IT_DAILY_LIMIT = 20;
/** AC-4: entries the recipe page panel shows. */
export const JOURNAL_LATEST_COUNT = 3;
/** AC-7: the history pages like Favorites. */
export const MADE_IT_PAGE_SIZE = FAVORITES_PAGE_SIZE;
/** AC-6: how long a removed row offers Undo. */
export const UNDO_WINDOW_MS = 5000;
/** AC-13: the note counter is announced from here down. */
export const COUNTER_ANNOUNCE_THRESHOLD = 100;

// Query keys (the same on both apps) -----------------------------------------------

export const recipeJournalQueryKey = (recipeId: string) => ["recipe-journal", recipeId] as const;
export const madeItQueryKeyPrefix = ["made-it"] as const;
export const madeItSummaryQueryKey = (mocktailsOnly: boolean) =>
  ["made-it", "summary", mocktailsOnly] as const;
export const madeItEntriesQueryKey = (locale: Locale, mocktailsOnly: boolean) =>
  ["made-it", "entries", locale, mocktailsOnly] as const;

// Types -------------------------------------------------------------------------------

export interface JournalEntry {
  readonly id: string;
  /** `YYYY-MM-DD`, kept as a string end to end (never `new Date(string)`). */
  readonly madeOn: string;
  readonly comment: string | null;
  readonly createdAt: string;
}

export interface RecipeJournal {
  readonly noteBody: string | null;
  readonly makeCount: number;
  readonly lastMadeOn: string | null;
  /** Up to 3, newest first by `madeOn`, then `createdAt`. */
  readonly latest: readonly JournalEntry[];
}

export interface MadeItSummary {
  readonly makeCount: number;
  readonly drinkCount: number;
  readonly coverImageUrl: string | null;
}

export interface MadeItHistoryEntry extends JournalEntry {
  readonly recipeId: string;
  /** Translated drink name. */
  readonly name: string;
  readonly baseName: string;
  readonly imageUrl: string | null;
  readonly alcoholicStatus: string;
}

/** A removed entry kept for the Undo window (AC-6). */
export interface RestorableEntry extends JournalEntry {
  readonly recipeId: string;
}

export type RecipeJournalError =
  | "made_it_limit"
  | "made_on_in_future"
  | "invalid_value"
  | "not_found"
  | "already_exists"
  | "unknown";

export type RecipeJournalResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: RecipeJournalError; readonly cause?: unknown };

export const EMPTY_RECIPE_JOURNAL: RecipeJournal = {
  noteBody: null,
  makeCount: 0,
  lastMadeOn: null,
  latest: [],
};

// Pure helpers ------------------------------------------------------------------------

const pad = (value: number, width: number): string => String(value).padStart(width, "0");

/**
 * The device's local calendar date as `YYYY-MM-DD`. Reads local year, month,
 * and day; never `toISOString`, which is UTC and gives the wrong day near
 * midnight (Value sourcing: "today").
 */
export function localDateString(now: Date): string {
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1, 2)}-${pad(now.getDate(), 2)}`;
}

const MADE_ON_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface DateParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/** Splits `YYYY-MM-DD`; null when malformed or not a real calendar day. */
export function parseMadeOn(madeOn: string): DateParts | null {
  const match = MADE_ON_PATTERN.exec(madeOn);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/** AC-5: a date the edit form may save: a real day from MADE_ON_MIN to `today`. */
export function isMadeOnInRange(madeOn: string, today: string): boolean {
  return parseMadeOn(madeOn) !== null && madeOn >= MADE_ON_MIN && madeOn <= today;
}

/**
 * AC-4, AC-7: a `made_on` date in the UI locale's format, built from its
 * parts and formatted in UTC so no timezone can shift it by a day.
 */
export function formatMadeOn(
  madeOn: string,
  locale: string,
  options: Intl.DateTimeFormatOptions = { dateStyle: "medium" },
): string {
  const parts = parseMadeOn(madeOn);
  if (!parts) {
    return madeOn;
  }
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(date);
}

/** AC-7: the month heading key, the `YYYY-MM` prefix. */
export function madeOnMonthKey(madeOn: string): string {
  return madeOn.slice(0, 7);
}

/** AC-7: "November 2026", locale formatted. */
export function formatMonthHeading(monthKey: string, locale: string): string {
  return formatMadeOn(`${monthKey}-01`, locale, { month: "long", year: "numeric" });
}

export interface MonthGroup<T> {
  readonly monthKey: string;
  readonly entries: readonly T[];
}

/**
 * AC-7: groups already ordered entries under month headings. Run it over all
 * loaded pages at once so a month split across pages keeps one heading.
 */
export function groupByMonth<T extends { readonly madeOn: string }>(
  entries: readonly T[],
): readonly MonthGroup<T>[] {
  return entries.reduce<readonly MonthGroup<T>[]>((groups, entry) => {
    const key = madeOnMonthKey(entry.madeOn);
    const last = groups[groups.length - 1];
    return last && last.monthKey === key
      ? [...groups.slice(0, -1), { monthKey: key, entries: [...last.entries, entry] }]
      : [...groups, { monthKey: key, entries: [entry] }];
  }, []);
}

/** History order: `made_on` desc, `created_at` desc, `id` desc. */
export function compareEntries(a: JournalEntry, b: JournalEntry): number {
  if (a.madeOn !== b.madeOn) {
    return a.madeOn < b.madeOn ? 1 : -1;
  }
  const aTime = Date.parse(a.createdAt);
  const bTime = Date.parse(b.createdAt);
  if (aTime !== bTime) {
    return bTime - aTime;
  }
  return a.id === b.id ? 0 : a.id < b.id ? 1 : -1;
}

export type NoteBodyCheck =
  | { readonly kind: "save"; readonly body: string }
  | { readonly kind: "delete" }
  | { readonly kind: "too_long" };

/** AC-2: trims; empty means delete the note. */
export function checkNoteBody(raw: string): NoteBodyCheck {
  const body = raw.trim();
  if (body.length === 0) {
    return { kind: "delete" };
  }
  return charLength(body) > NOTE_BODY_MAX ? { kind: "too_long" } : { kind: "save", body };
}

export type CommentCheck =
  { readonly ok: true; readonly comment: string | null } | { readonly ok: false };

/** AC-5: trims; empty means no comment. */
export function checkComment(raw: string): CommentCheck {
  const comment = raw.trim();
  if (comment.length === 0) {
    return { ok: true, comment: null };
  }
  return charLength(comment) > COMMENT_MAX ? { ok: false } : { ok: true, comment };
}

/** Cuts input at a code point limit (AC-2: input stops at 1000 characters). */
export function clampToLength(value: string, max: number): string {
  const chars = [...value];
  return chars.length > max ? chars.slice(0, max).join("") : value;
}

export type NoteSaveAction = "created" | "updated" | "deleted";

/**
 * AC-12: the `action` of `recipe_note_saved`. Null when nothing is sent
 * (an empty save with no note before).
 */
export function noteSaveAction(before: string | null, afterTrimmed: string): NoteSaveAction | null {
  if (afterTrimmed.length === 0) {
    return before === null ? null : "deleted";
  }
  return before === null ? "created" : "updated";
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Runtime guard for the `latest` jsonb of fetch_recipe_journal; drops malformed items. */
export function parseJournalEntries(value: unknown): readonly JournalEntry[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item: unknown): JournalEntry[] => {
    if (!isRecord(item)) {
      return [];
    }
    const { id, made_on, comment, created_at } = item;
    if (typeof id !== "string" || typeof made_on !== "string" || typeof created_at !== "string") {
      return [];
    }
    if (comment !== null && comment !== undefined && typeof comment !== "string") {
      return [];
    }
    return [{ id, madeOn: made_on, comment: comment ?? null, createdAt: created_at }];
  });
}

// Optimistic updates (pure, used by both apps) ------------------------------------------

/** AC-3, AC-6: the panel with one entry added (a new log or an Undo). */
export function journalWithEntry(journal: RecipeJournal, entry: JournalEntry): RecipeJournal {
  const latest = [...journal.latest.filter((e) => e.id !== entry.id), entry]
    .sort(compareEntries)
    .slice(0, JOURNAL_LATEST_COUNT);
  const lastMadeOn =
    journal.lastMadeOn === null || entry.madeOn > journal.lastMadeOn
      ? entry.madeOn
      : journal.lastMadeOn;
  return { ...journal, makeCount: journal.makeCount + 1, lastMadeOn, latest };
}

/**
 * AC-6: the panel with one entry gone. The last date and the list refill
 * from the next refetch; until then the list may show one fewer row.
 */
export function journalWithoutEntry(journal: RecipeJournal, entryId: string): RecipeJournal {
  const latest = journal.latest.filter((e) => e.id !== entryId);
  const makeCount = Math.max(journal.makeCount - 1, 0);
  return {
    ...journal,
    makeCount,
    lastMadeOn: makeCount === 0 ? null : journal.lastMadeOn,
    latest,
  };
}

/** AC-5: the panel with one entry's date and comment changed, reordered. */
export function journalWithEditedEntry(
  journal: RecipeJournal,
  entry: Pick<JournalEntry, "id" | "madeOn" | "comment">,
): RecipeJournal {
  const latest = journal.latest
    .map((e) => (e.id === entry.id ? { ...e, madeOn: entry.madeOn, comment: entry.comment } : e))
    .sort(compareEntries);
  const lastMadeOn =
    journal.lastMadeOn === null || entry.madeOn > journal.lastMadeOn
      ? entry.madeOn
      : journal.lastMadeOn;
  return { ...journal, latest, lastMadeOn };
}

export type EntryListItem<T extends JournalEntry> =
  { readonly kind: "entry"; readonly entry: T } | { readonly kind: "removed"; readonly entry: T };

/**
 * AC-6: a list with each removed entry shown as an "Entry removed · Undo"
 * row in its own place in the order, even after a refetch dropped it.
 * `removed` holds the entries still inside their Undo window.
 */
export function withRemovedRows<T extends JournalEntry>(
  entries: readonly T[],
  removed: readonly T[],
): readonly EntryListItem<T>[] {
  const removedIds = new Set(removed.map((entry) => entry.id));
  const live = entries
    .filter((entry) => !removedIds.has(entry.id))
    .map((entry): EntryListItem<T> => ({ kind: "entry", entry }));
  const ghosts = removed.map((entry): EntryListItem<T> => ({ kind: "removed", entry }));
  return [...live, ...ghosts].sort((a, b) => compareEntries(a.entry, b.entry));
}

// Errors -------------------------------------------------------------------------------

interface ErrorLike {
  readonly code?: unknown;
  readonly message?: unknown;
}

const RAISED_ERRORS: Readonly<Record<string, RecipeJournalError>> = {
  made_it_limit: "made_it_limit",
  made_on_in_future: "made_on_in_future",
};

/** Maps a Supabase/Postgres error to an expected failure; anything else is `unknown`. */
export function recipeJournalErrorFromPostgres(error: unknown): RecipeJournalError {
  const { code, message } = (error ?? {}) as ErrorLike;
  const text = typeof message === "string" ? message.trim() : "";
  if (code === "P0001") {
    return RAISED_ERRORS[text] ?? "unknown";
  }
  if (code === "23514") {
    return "invalid_value";
  }
  if (code === "23503") {
    return "not_found";
  }
  if (code === "23505") {
    return "already_exists";
  }
  return "unknown";
}

function failure<T>(error: unknown): RecipeJournalResult<T> {
  return { ok: false, error: recipeJournalErrorFromPostgres(error), cause: error };
}

const ENTRY_COLUMNS = "id, made_on, comment, created_at" as const;

function toEntry(row: {
  id: string;
  made_on: string;
  comment: string | null;
  created_at: string;
}): JournalEntry {
  return { id: row.id, madeOn: row.made_on, comment: row.comment, createdAt: row.created_at };
}

// Reads ------------------------------------------------------------------------------

/** AC-1, AC-4: the panel. Empty when nothing exists or the recipe isn't visible. */
export async function fetchRecipeJournal(client: Client, recipeId: string): Promise<RecipeJournal> {
  const { data, error } = await client.rpc("fetch_recipe_journal", { p_recipe_id: recipeId });
  if (error) {
    throw error;
  }
  const row = data?.[0];
  if (!row) {
    return EMPTY_RECIPE_JOURNAL;
  }
  return {
    noteBody: row.note_body ?? null,
    makeCount: row.make_count ?? 0,
    lastMadeOn: row.last_made_on ?? null,
    latest: parseJournalEntries(row.latest),
  };
}

/** AC-7, AC-8: totals for the Saved row and the history top line. */
export async function fetchMadeItSummary(
  client: Client,
  { mocktailsOnly = false }: { readonly mocktailsOnly?: boolean } = {},
): Promise<MadeItSummary> {
  const { data, error } = await client.rpc(
    "fetch_made_it_summary",
    mocktailsOnly ? { p_mocktails_only: true } : {},
  );
  if (error) {
    throw error;
  }
  const row = data?.[0];
  return {
    makeCount: row?.make_count ?? 0,
    drinkCount: row?.drink_count ?? 0,
    coverImageUrl: row?.cover_image_url ?? null,
  };
}

export interface FetchMadeItEntriesParams {
  readonly pageLimit?: number;
  readonly pageOffset?: number;
  readonly locale?: Locale;
  readonly mocktailsOnly?: boolean;
}

/** AC-7 to AC-9: one page of the caller's visible history, newest first. */
export async function fetchMadeItEntries(
  client: Client,
  {
    pageLimit = MADE_IT_PAGE_SIZE,
    pageOffset = 0,
    locale = DEFAULT_LOCALE,
    mocktailsOnly = false,
  }: FetchMadeItEntriesParams = {},
): Promise<MadeItHistoryEntry[]> {
  const { data, error } = await client.rpc("fetch_made_it_entries", {
    p_locale: locale,
    p_page_limit: pageLimit,
    p_page_offset: pageOffset,
    ...(mocktailsOnly ? { p_mocktails_only: true } : {}),
  });
  if (error) {
    throw error;
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    madeOn: row.made_on,
    comment: row.comment ?? null,
    createdAt: row.created_at,
    recipeId: row.recipe_id,
    name: row.name,
    baseName: row.base_name,
    imageUrl: row.image_url ?? null,
    alcoholicStatus: row.alcoholic_status,
  }));
}

// Writes -----------------------------------------------------------------------------

/**
 * AC-2: saves a trimmed, non empty body (last save wins). An update first,
 * then an insert when no note exists: a PostgREST upsert would also write
 * recipe_id in its "do update", which the column grants (update (body)
 * only) refuse. A parallel first save that wins the insert makes ours
 * update instead.
 */
export async function saveRecipeNote(
  client: Client,
  recipeId: string,
  body: string,
): Promise<RecipeJournalResult<string>> {
  const update = () =>
    client.from("recipe_notes").update({ body }).eq("recipe_id", recipeId).select("body");

  const updated = await update();
  if (updated.error) {
    return failure(updated.error);
  }
  if (updated.data.length > 0) {
    return { ok: true, value: updated.data[0]!.body };
  }

  const inserted = await client
    .from("recipe_notes")
    .insert({ recipe_id: recipeId, body })
    .select("body")
    .single();
  if (!inserted.error) {
    return { ok: true, value: inserted.data.body };
  }
  if (recipeJournalErrorFromPostgres(inserted.error) !== "already_exists") {
    return failure(inserted.error);
  }

  const retried = await update();
  if (retried.error) {
    return failure(retried.error);
  }
  const row = retried.data[0];
  return row ? { ok: true, value: row.body } : { ok: false, error: "unknown" };
}

/** AC-2: an empty save removes the note (0 rows when absent is fine). */
export async function deleteRecipeNote(
  client: Client,
  recipeId: string,
): Promise<RecipeJournalResult<null>> {
  const { error } = await client.from("recipe_notes").delete().eq("recipe_id", recipeId);
  return error ? failure(error) : { ok: true, value: null };
}

export interface LogMakeInput {
  /** From `crypto.randomUUID()`, so the optimistic row matches (AC-3). */
  readonly id: string;
  readonly recipeId: string;
  /** Device local today, from `localDateString`. */
  readonly madeOn: string;
}

/** AC-3: one tap log. */
export async function logMake(
  client: Client,
  { id, recipeId, madeOn }: LogMakeInput,
): Promise<RecipeJournalResult<JournalEntry>> {
  const { data, error } = await client
    .from("made_it_entries")
    .insert({ id, recipe_id: recipeId, made_on: madeOn })
    .select(ENTRY_COLUMNS)
    .single();
  return error ? failure(error) : { ok: true, value: toEntry(data) };
}

export interface EditEntryInput {
  readonly id: string;
  readonly madeOn: string;
  /** Trimmed, or null for no comment. */
  readonly comment: string | null;
}

/** AC-5: changes an entry's date and comment. */
export async function updateMadeItEntry(
  client: Client,
  { id, madeOn, comment }: EditEntryInput,
): Promise<RecipeJournalResult<JournalEntry>> {
  const { data, error } = await client
    .from("made_it_entries")
    .update({ made_on: madeOn, comment })
    .eq("id", id)
    .select(ENTRY_COLUMNS)
    .maybeSingle();
  if (error) {
    return failure(error);
  }
  return data ? { ok: true, value: toEntry(data) } : { ok: false, error: "not_found" };
}

/** AC-6: Remove deletes at once (0 rows when already gone is fine). */
export async function deleteMadeItEntry(
  client: Client,
  id: string,
): Promise<RecipeJournalResult<null>> {
  const { error } = await client.from("made_it_entries").delete().eq("id", id);
  return error ? failure(error) : { ok: true, value: null };
}

/**
 * AC-6: Undo puts the kept row back with its same id, date, comment, and
 * logged time. Already restored (23505) counts as success.
 */
export async function restoreMadeItEntry(
  client: Client,
  entry: RestorableEntry,
): Promise<RecipeJournalResult<null>> {
  const { error } = await client.from("made_it_entries").insert({
    id: entry.id,
    recipe_id: entry.recipeId,
    made_on: entry.madeOn,
    comment: entry.comment,
    created_at: entry.createdAt,
  });
  if (error && recipeJournalErrorFromPostgres(error) !== "already_exists") {
    return failure(error);
  }
  return { ok: true, value: null };
}
