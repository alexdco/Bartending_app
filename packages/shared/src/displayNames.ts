// Display names (spec 0068). A new or changed name is a candidate until
// screening clears it; user_preferences.display_name is the approved, public
// name. Writes go only through set_display_name, public reads only through
// get_display_names, and the owner's own state through get_my_display_name.
// Explicit error returns, never a throw.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { validateDisplayName, type DisplayNameValidationError } from "./initials";

/** What set_display_name did. unchanged and cancelled are successes too. */
export type SetDisplayNameStatus = "pending" | "cleared" | "cancelled" | "unchanged";

/** The candidate's state: null when there is none. Never `approved`. */
export type DisplayNameCandidateStatus = "pending" | "flagged" | null;

export type UpdateDisplayNameError =
  | {
      readonly reason: "invalid_display_name";
      /** Set when the client caught it before the request. */
      readonly detail: DisplayNameValidationError | null;
    }
  | { readonly reason: "rename_too_soon"; readonly retryAt: string | null }
  | { readonly reason: "anonymous_not_allowed" }
  | { readonly reason: "no_session" }
  | { readonly reason: "request_failed"; readonly message: string };

export interface UpdateDisplayNameData {
  readonly status: SetDisplayNameStatus;
  /** The approved, public name after the call. */
  readonly displayName: string | null;
  /** The candidate waiting for screening, if any. */
  readonly pendingDisplayName: string | null;
}

export type UpdateDisplayNameResult =
  | { readonly data: UpdateDisplayNameData; readonly error: null }
  | { readonly data: null; readonly error: UpdateDisplayNameError };

interface PostgrestLikeError {
  readonly code?: string;
  readonly message: string;
  readonly details?: string | null;
}

/** Pure: a set_display_name error into a typed reason. */
export function toUpdateDisplayNameError(error: PostgrestLikeError): UpdateDisplayNameError {
  if (error.code === "P0001") {
    switch (error.message) {
      case "invalid_display_name":
        return { reason: "invalid_display_name", detail: null };
      case "rename_too_soon":
        return { reason: "rename_too_soon", retryAt: error.details || null };
      case "anonymous_not_allowed":
        return { reason: "anonymous_not_allowed" };
    }
  }
  return { reason: "request_failed", message: error.message };
}

const SET_STATUSES: readonly SetDisplayNameStatus[] = [
  "pending",
  "cleared",
  "cancelled",
  "unchanged",
];

const asString = (value: unknown): string | null => (typeof value === "string" ? value : null);

/** Pure: the set_display_name jsonb into data, or null when the shape is wrong. */
export function parseSetDisplayNameResult(value: unknown): UpdateDisplayNameData | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const status = SET_STATUSES.find((candidate) => candidate === row.status);
  if (!status) return null;
  return {
    status,
    displayName: asString(row.display_name),
    pendingDisplayName: asString(row.pending_display_name),
  };
}

/**
 * Sets, replaces, or clears (empty input) the caller's display name. A real
 * change becomes a pending candidate; the public name changes only once
 * screening allows it (AC-1, AC-2). Validated first with the server's rule.
 */
export async function updateDisplayName(
  client: SupabaseClient<Database>,
  rawValue: string,
): Promise<UpdateDisplayNameResult> {
  const { trimmed, error: validationError } = validateDisplayName(rawValue);

  if (validationError) {
    return { data: null, error: { reason: "invalid_display_name", detail: validationError } };
  }

  const { data: sessionData, error: sessionError } = await client.auth.getSession();

  if (sessionError || !sessionData.session?.user.id) {
    return { data: null, error: { reason: "no_session" } };
  }

  const { data, error } = await client.rpc("set_display_name", { p_name: trimmed });

  if (error) {
    return { data: null, error: toUpdateDisplayNameError(error) };
  }

  const parsed = parseSetDisplayNameResult(data);
  return parsed
    ? { data: parsed, error: null }
    : { data: null, error: { reason: "request_failed", message: "unexpected response" } };
}

export interface DisplayNameState {
  /** The approved, public name. */
  readonly displayName: string | null;
  readonly pendingDisplayName: string | null;
  readonly status: DisplayNameCandidateStatus;
  /** When a rename is next allowed, or null when it is allowed now. */
  readonly nextRenameAt: string | null;
}

export type FetchDisplayNameStateResult =
  | { readonly data: DisplayNameState; readonly error: null }
  | {
      readonly data: null;
      readonly error: { readonly reason: "request_failed"; readonly message: string };
    };

/** Pure: the get_my_display_name jsonb into state, or null when the shape is wrong. */
export function parseDisplayNameState(value: unknown): DisplayNameState | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const status: DisplayNameCandidateStatus =
    row.status === "pending" || row.status === "flagged" ? row.status : null;
  return {
    displayName: asString(row.display_name),
    pendingDisplayName: asString(row.pending_display_name),
    status,
    nextRenameAt: asString(row.next_rename_at),
  };
}

/** The caller's own name state, for the account page status line (AC-11). */
export async function fetchDisplayNameState(
  client: SupabaseClient<Database>,
): Promise<FetchDisplayNameStateResult> {
  const { data, error } = await client.rpc("get_my_display_name");

  if (error) {
    return { data: null, error: { reason: "request_failed", message: error.message } };
  }

  const parsed = parseDisplayNameState(data);
  return parsed
    ? { data: parsed, error: null }
    : { data: null, error: { reason: "request_failed", message: "unexpected response" } };
}

/** get_display_names takes at most this many ids per call. */
export const DISPLAY_NAMES_CHUNK_SIZE = 200;

/** Pure: unique ids split into chunks the RPC accepts. */
export function chunkUserIds(
  userIds: readonly string[],
  size = DISPLAY_NAMES_CHUNK_SIZE,
): string[][] {
  const unique = [...new Set(userIds)];
  return Array.from({ length: Math.ceil(unique.length / size) }, (_, index) =>
    unique.slice(index * size, (index + 1) * size),
  );
}

/**
 * Approved names for these users (AC-14), readable by guests too. Users with
 * no approved name have no entry, so callers show the fallback. On any error
 * it returns an empty map (everyone shows the fallback) and logs; ids only,
 * never names.
 */
export async function fetchDisplayNames(
  client: SupabaseClient<Database>,
  userIds: readonly string[],
): Promise<Map<string, string>> {
  const chunks = chunkUserIds(userIds);
  if (chunks.length === 0) return new Map();

  const results = await Promise.all(
    chunks.map((chunk) => client.rpc("get_display_names", { p_user_ids: chunk })),
  );

  const failure = results.find((result) => result.error);
  if (failure?.error) {
    console.error("fetchDisplayNames failed", {
      message: failure.error.message,
      count: userIds.length,
    });
    return new Map();
  }

  return new Map(
    results.flatMap((result) =>
      (result.data ?? []).flatMap((row) =>
        row.user_id && row.display_name ? [[row.user_id, row.display_name] as const] : [],
      ),
    ),
  );
}
