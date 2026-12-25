// Admin Learn article management (spec 0069). The admin reads and writes
// learn_articles through their own session; RLS (admin policies) is the real
// boundary. Every write returns an explicit { data, error }, never throws for
// an expected failure. Admin is web only today, but this stays platform
// neutral like the rest of the package.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import {
  charLength,
  isLearnCategory,
  learnSummaryIssue,
  type LearnCategory,
  type LearnSummaryIssue,
} from "./learnArticles";

export const ADMIN_LEARN_ARTICLES_PAGE_SIZE = 50;

export const LEARN_TITLE_MIN_CHARS = 3;
export const LEARN_TITLE_MAX_CHARS = 120;
export const LEARN_BODY_MAX_CHARS = 20_000;
export const LEARN_DRAFT_TOPIC_MIN_CHARS = 10;
export const LEARN_DRAFT_TOPIC_MAX_CHARS = 1_000;
/** The typical range the body word count hint shows; it never blocks a save. */
export const LEARN_TYPICAL_WORDS = { min: 300, max: 800 } as const;

export const LEARN_ARTICLE_STATUSES = ["draft", "published", "archived"] as const;
export type LearnArticleStatus = (typeof LEARN_ARTICLE_STATUSES)[number];

export function isLearnArticleStatus(
  value: string | null | undefined,
): value is LearnArticleStatus {
  return LEARN_ARTICLE_STATUSES.includes(value as LearnArticleStatus);
}

export interface AdminLearnArticle {
  readonly id: string;
  readonly title: string;
  readonly category: LearnCategory;
  readonly summary: string;
  readonly bodyMarkdown: string;
  readonly status: LearnArticleStatus;
  readonly sourceTopic: string | null;
  readonly createdAt: string;
  /** The exact PostgREST string (microseconds); never parse it into a Date. */
  readonly updatedAt: string;
  readonly publishedAt: string | null;
}

export interface AdminLearnArticleListRow {
  readonly id: string;
  readonly title: string;
  readonly category: LearnCategory;
  readonly status: LearnArticleStatus;
  readonly updatedAt: string;
  readonly publishedAt: string | null;
}

export interface AdminLearnArticleCursor {
  readonly updatedAt: string;
  readonly id: string;
}

export interface AdminLearnArticlePage {
  readonly rows: readonly AdminLearnArticleListRow[];
  readonly nextCursor: AdminLearnArticleCursor | null;
}

export interface AdminLearnArticleFilters {
  readonly status?: LearnArticleStatus;
  readonly category?: LearnCategory;
  readonly q?: string;
}

// ---- Validation (AC-4) ------------------------------------------------------

export interface LearnArticleFormValues {
  readonly title: string;
  readonly category: string;
  readonly summary: string;
  readonly bodyMarkdown: string;
  readonly status: string;
}

export interface ValidLearnArticleInput {
  readonly title: string;
  readonly category: LearnCategory;
  readonly summary: string;
  readonly bodyMarkdown: string;
  readonly status: LearnArticleStatus;
}

export type LearnArticleFieldErrors = {
  readonly title?: "length";
  readonly category?: "invalid";
  readonly summary?: LearnSummaryIssue;
  readonly bodyMarkdown?: "length";
  readonly status?: "invalid";
};

export type ValidateLearnArticleResult =
  | { data: ValidLearnArticleInput; error: null }
  | { data: null; error: { reason: "invalid"; fieldErrors: LearnArticleFieldErrors } };

export function isValidLearnTitle(title: string): boolean {
  const length = charLength(title.trim());
  return length >= LEARN_TITLE_MIN_CHARS && length <= LEARN_TITLE_MAX_CHARS;
}

export function isValidLearnDraftTopic(topic: string): boolean {
  const length = charLength(topic.trim());
  return length >= LEARN_DRAFT_TOPIC_MIN_CHARS && length <= LEARN_DRAFT_TOPIC_MAX_CHARS;
}

/** Pure: trims title and summary, then checks every field against the DB rules. */
export function validateLearnArticleInput(
  values: LearnArticleFormValues,
): ValidateLearnArticleResult {
  const title = values.title.trim();
  const summary = values.summary.trim();
  const bodyLength = charLength(values.bodyMarkdown);
  const summaryIssue = learnSummaryIssue(summary);

  const fieldErrors: LearnArticleFieldErrors = {
    ...(isValidLearnTitle(title) ? {} : { title: "length" as const }),
    ...(isLearnCategory(values.category) ? {} : { category: "invalid" as const }),
    ...(summaryIssue ? { summary: summaryIssue } : {}),
    ...(bodyLength >= 1 && bodyLength <= LEARN_BODY_MAX_CHARS
      ? {}
      : { bodyMarkdown: "length" as const }),
    ...(isLearnArticleStatus(values.status) ? {} : { status: "invalid" as const }),
  };

  if (
    Object.keys(fieldErrors).length > 0 ||
    !isLearnCategory(values.category) ||
    !isLearnArticleStatus(values.status)
  ) {
    return { data: null, error: { reason: "invalid", fieldErrors } };
  }

  return {
    data: {
      title,
      category: values.category,
      summary,
      bodyMarkdown: values.bodyMarkdown,
      status: values.status,
    },
    error: null,
  };
}

/** Pure: the body's word count for the "300 to 800 words is typical" hint. */
export function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => word.length > 0).length;
}

// ---- Errors -------------------------------------------------------------------

export type AdminLearnArticleError =
  | { reason: "invalid"; fieldErrors: LearnArticleFieldErrors }
  | { reason: "stale" }
  | { reason: "forbidden" }
  | { reason: "was_published" }
  | { reason: "unknown"; message: string };

type Outcome<T> = { data: T; error: null } | { data: null; error: AdminLearnArticleError };

interface PostgrestLikeError {
  readonly code?: string;
  readonly message: string;
}

const fromDbError = (error: PostgrestLikeError): AdminLearnArticleError =>
  error.code === "42501" ? { reason: "forbidden" } : { reason: "unknown", message: error.message };

// ---- Reads --------------------------------------------------------------------

const ARTICLE_COLUMNS =
  "id, title, category, summary, body_markdown, status, source_topic, created_at, updated_at, published_at";

type ArticleRow = Pick<
  Database["public"]["Tables"]["learn_articles"]["Row"],
  | "id"
  | "title"
  | "category"
  | "summary"
  | "body_markdown"
  | "status"
  | "source_topic"
  | "created_at"
  | "updated_at"
  | "published_at"
>;

function toAdminArticle(row: ArticleRow): AdminLearnArticle | null {
  if (!isLearnCategory(row.category) || !isLearnArticleStatus(row.status)) return null;
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    summary: row.summary,
    bodyMarkdown: row.body_markdown,
    status: row.status,
    sourceTopic: row.source_topic,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
  };
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Postgres throws 22P02 on a malformed uuid, so callers check before querying. */
export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

/** Any status, through the admin select policy. Null for an unknown id. */
export async function fetchAdminLearnArticle(
  client: SupabaseClient<Database>,
  id: string,
): Promise<Outcome<AdminLearnArticle | null>> {
  if (!isUuid(id)) return { data: null, error: null };

  const { data, error } = await client
    .from("learn_articles")
    .select(ARTICLE_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) return { data: null, error: fromDbError(error) };
  return { data: data ? toAdminArticle(data) : null, error: null };
}

/** Pure: escapes the ILIKE wildcards so a search for "50%" means the text. */
export function escapeIlike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Pure: the keyset cursor filter. Timestamps are quoted (they hold ":" and "+"). */
export function cursorFilter(cursor: AdminLearnArticleCursor): string {
  return `updated_at.lt."${cursor.updatedAt}",and(updated_at.eq."${cursor.updatedAt}",id.lt.${cursor.id})`;
}

/** Newest updated_at first, 50 per page; a 51st row means there's another page (AC-1). */
export async function listAdminLearnArticles(
  client: SupabaseClient<Database>,
  options: AdminLearnArticleFilters & {
    readonly cursor?: AdminLearnArticleCursor;
    readonly limit?: number;
  },
): Promise<Outcome<AdminLearnArticlePage>> {
  const limit = options.limit ?? ADMIN_LEARN_ARTICLES_PAGE_SIZE;
  const q = options.q?.trim() ?? "";

  const base = client
    .from("learn_articles")
    .select("id, title, category, status, updated_at, published_at");
  const withStatus = options.status ? base.eq("status", options.status) : base;
  const withCategory = options.category ? withStatus.eq("category", options.category) : withStatus;
  const withSearch = q ? withCategory.ilike("title", `%${escapeIlike(q)}%`) : withCategory;
  const withCursor = options.cursor ? withSearch.or(cursorFilter(options.cursor)) : withSearch;

  const { data, error } = await withCursor
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit + 1);

  if (error) return { data: null, error: fromDbError(error) };

  const parsed = (data ?? []).flatMap((row): AdminLearnArticleListRow[] =>
    isLearnCategory(row.category) && isLearnArticleStatus(row.status)
      ? [
          {
            id: row.id,
            title: row.title,
            category: row.category,
            status: row.status,
            updatedAt: row.updated_at,
            publishedAt: row.published_at,
          },
        ]
      : [],
  );
  const rows = parsed.slice(0, limit);
  const last = rows[rows.length - 1];
  const nextCursor =
    (data ?? []).length > limit && last ? { updatedAt: last.updatedAt, id: last.id } : null;

  return { data: { rows, nextCursor }, error: null };
}

// ---- Writes -------------------------------------------------------------------
// Callers check the session is a non anonymous admin first, so a zero row
// update can only mean the row changed (stale, AC-12).

export interface SavedLearnArticle {
  readonly id: string;
  readonly updatedAt: string;
  readonly publishedAt: string | null;
}

const SAVED_COLUMNS = "id, updated_at, published_at";

const toSaved = (row: {
  id: string;
  updated_at: string;
  published_at: string | null;
}): SavedLearnArticle => ({
  id: row.id,
  updatedAt: row.updated_at,
  publishedAt: row.published_at,
});

/** published_at is never sent: the trigger owns it (AC-5). */
export async function insertLearnArticle(
  client: SupabaseClient<Database>,
  input: ValidLearnArticleInput,
  sourceTopic: string | undefined,
): Promise<Outcome<SavedLearnArticle>> {
  const { data, error } = await client
    .from("learn_articles")
    .insert({
      title: input.title,
      category: input.category,
      summary: input.summary,
      body_markdown: input.bodyMarkdown,
      status: input.status,
      source_topic: sourceTopic ?? null,
    })
    .select(SAVED_COLUMNS)
    .single();

  if (error) return { data: null, error: fromDbError(error) };
  return { data: toSaved(data), error: null };
}

/** Leaves source_topic out when undefined, so the stored value is kept. */
export async function updateLearnArticle(
  client: SupabaseClient<Database>,
  id: string,
  expectedUpdatedAt: string,
  input: ValidLearnArticleInput,
  sourceTopic: string | undefined,
): Promise<Outcome<SavedLearnArticle>> {
  const { data, error } = await client
    .from("learn_articles")
    .update({
      title: input.title,
      category: input.category,
      summary: input.summary,
      body_markdown: input.bodyMarkdown,
      status: input.status,
      ...(sourceTopic === undefined ? {} : { source_topic: sourceTopic }),
    })
    .eq("id", id)
    .eq("updated_at", expectedUpdatedAt)
    .select(SAVED_COLUMNS);

  if (error) return { data: null, error: fromDbError(error) };
  const row = data?.[0];
  return row ? { data: toSaved(row), error: null } : { data: null, error: { reason: "stale" } };
}

/** Archive keeps the row and its quiz links; same stale guard as a save (AC-8). */
export async function archiveLearnArticleRow(
  client: SupabaseClient<Database>,
  id: string,
  expectedUpdatedAt: string,
): Promise<Outcome<SavedLearnArticle>> {
  const { data, error } = await client
    .from("learn_articles")
    .update({ status: "archived" })
    .eq("id", id)
    .eq("updated_at", expectedUpdatedAt)
    .select(SAVED_COLUMNS);

  if (error) return { data: null, error: fromDbError(error) };
  const row = data?.[0];
  return row ? { data: toSaved(row), error: null } : { data: null, error: { reason: "stale" } };
}

/**
 * RLS only lets a never published row go (AC-9). Zero rows deleted means
 * either it was published (still there) or it's already gone (success).
 */
export async function deleteLearnArticleRow(
  client: SupabaseClient<Database>,
  id: string,
): Promise<Outcome<{ id: string }>> {
  const { data, error } = await client.from("learn_articles").delete().eq("id", id).select("id");

  if (error) return { data: null, error: fromDbError(error) };
  if ((data ?? []).length > 0) return { data: { id }, error: null };

  const check = await client.from("learn_articles").select("id").eq("id", id).maybeSingle();
  if (check.error) return { data: null, error: fromDbError(check.error) };
  return check.data
    ? { data: null, error: { reason: "was_published" } }
    : { data: { id }, error: null };
}
