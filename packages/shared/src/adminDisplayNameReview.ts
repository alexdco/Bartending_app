// The Names group in the admin Needs review tab (spec 0068 AC-3, AC-4,
// AC-10, AC-12). Flagged display name candidates, and candidates still
// unscreened 6 hours after they were submitted. Admin is web only today, but
// this stays platform neutral like the rest of the package.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "./database.types";

export const ADMIN_NAME_REVIEW_PAGE_SIZE = 50;

export const NAME_REVIEW_LABELS = ["flagged", "not_screened"] as const;
export type NameReviewLabel = (typeof NAME_REVIEW_LABELS)[number];

export interface AdminNameReviewRow {
  readonly userId: string;
  /** The approved, public name (null shows the fallback). */
  readonly approvedName: string | null;
  readonly candidate: string;
  /** A backfill row: the person's existing name, screened once (AC-12). */
  readonly isExistingName: boolean;
  readonly status: "pending" | "flagged";
  readonly label: NameReviewLabel;
  /** The model's reason. Admin only, never shown to the owner. */
  readonly flagNote: string | null;
  readonly screeningAttempts: number;
  /** The candidate's version token; Approve and Reset send it back. */
  readonly submittedAt: string;
}

export interface AdminNameReviewCursor {
  readonly label: NameReviewLabel;
  readonly submittedAt: string;
  readonly userId: string;
}

export interface AdminNameReviewPage {
  readonly rows: readonly AdminNameReviewRow[];
  readonly nextCursor: AdminNameReviewCursor | null;
}

type JsonRecord = { [key: string]: Json | undefined };

const isRecord = (value: Json | undefined): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asString = (value: Json | undefined): string | null =>
  typeof value === "string" ? value : null;

const asLabel = (value: Json | undefined): NameReviewLabel | null =>
  NAME_REVIEW_LABELS.find((label) => label === value) ?? null;

function parseRow(value: Json): AdminNameReviewRow | null {
  if (!isRecord(value)) return null;
  const userId = asString(value.user_id);
  const candidate = asString(value.candidate);
  const submittedAt = asString(value.submitted_at);
  const label = asLabel(value.label);
  const status = value.status === "pending" || value.status === "flagged" ? value.status : null;
  if (!userId || !candidate || !submittedAt || !label || !status) return null;

  return {
    userId,
    approvedName: asString(value.approved_name),
    candidate,
    isExistingName: value.is_existing_name === true,
    status,
    label,
    flagNote: asString(value.flag_note),
    screeningAttempts: typeof value.screening_attempts === "number" ? value.screening_attempts : 0,
    submittedAt,
  };
}

/** Pure: the queue function's jsonb page into typed rows (bad rows are skipped). */
export function parseAdminNameReviewPage(value: Json): AdminNameReviewPage {
  if (!isRecord(value)) return { rows: [], nextCursor: null };

  const rows = Array.isArray(value.rows)
    ? value.rows.flatMap((row) => {
        const parsed = parseRow(row);
        return parsed ? [parsed] : [];
      })
    : [];

  const cursor = isRecord(value.next_cursor) ? value.next_cursor : null;
  const label = cursor ? asLabel(cursor.label) : null;
  const submittedAt = cursor ? asString(cursor.submitted_at) : null;
  const userId = cursor ? asString(cursor.user_id) : null;

  return {
    rows,
    nextCursor: label && submittedAt && userId ? { label, submittedAt, userId } : null,
  };
}

/** One page of the Names group. Throws on error, like the other admin list fetches. */
export async function fetchAdminNameReviewQueue(
  client: SupabaseClient<Database>,
  cursor: AdminNameReviewCursor | null = null,
  limit: number = ADMIN_NAME_REVIEW_PAGE_SIZE,
): Promise<AdminNameReviewPage> {
  const { data, error } = await client.rpc("admin_display_name_review_queue", {
    p_limit: limit,
    ...(cursor
      ? {
          p_cursor_label: cursor.label,
          p_cursor_submitted_at: cursor.submittedAt,
          p_cursor_user_id: cursor.userId,
        }
      : {}),
  });
  if (error) throw error;
  return parseAdminNameReviewPage(data);
}

export type AdminNameAction = "approve" | "reset";

export type AdminNameActionError =
  | { readonly reason: "forbidden" }
  | { readonly reason: "request_failed"; readonly message: string };

/**
 * `stale` is a success: the person replaced or cancelled the candidate since
 * the queue loaded, so nothing changed (AC-4).
 */
export type AdminNameActionResult =
  | { readonly data: "approved" | "reset" | "stale"; readonly error: null }
  | { readonly data: null; readonly error: AdminNameActionError };

/** Pure: the RPC's answer or error into a typed result. */
export function toAdminNameActionResult(
  data: unknown,
  error: { readonly message: string } | null,
): AdminNameActionResult {
  if (error) {
    return error.message.trim() === "forbidden"
      ? { data: null, error: { reason: "forbidden" } }
      : { data: null, error: { reason: "request_failed", message: error.message } };
  }
  return data === "approved" || data === "reset" || data === "stale"
    ? { data, error: null }
    : { data: null, error: { reason: "request_failed", message: "unexpected response" } };
}

/**
 * Approve publishes the candidate and counts as the person's rename for the
 * day. Reset clears both names (the person shows as "Community member") and
 * their rename limits (AC-4).
 */
export async function adminActOnDisplayName(
  client: SupabaseClient<Database>,
  action: AdminNameAction,
  row: Pick<AdminNameReviewRow, "userId" | "submittedAt">,
): Promise<AdminNameActionResult> {
  const args = { p_user_id: row.userId, p_submitted_at: row.submittedAt };
  const { data, error } =
    action === "approve"
      ? await client.rpc("admin_approve_display_name", args)
      : await client.rpc("admin_reset_display_name", args);
  return toAdminNameActionResult(data, error);
}
