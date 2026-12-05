import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "./database.types";
import type { SaveResult } from "./saveQueue";

/**
 * Spec 0081: the taste profile. Eight tastes, each from -2 (strongly
 * dislike) to +2 (strongly like), saved in `user_taste_profile` for the
 * caller (guests too). A row exists means the quiz was taken; reset deletes
 * it. Ranking reads the row inside SQL, never from the client.
 */

/** AC-1: the quiz order. "Strong" is stored in `boozy`. */
export const TASTE_AXES = [
  "sweet",
  "sour",
  "bitter",
  "boozy",
  "fruity",
  "refreshing",
  "creamy",
  "spicy",
] as const;

export type TasteAxis = (typeof TASTE_AXES)[number];

/** AC-1: the five steps, strongly dislike to strongly like. */
export const TASTE_STEPS = [-2, -1, 0, 1, 2] as const;

export type TasteValue = (typeof TASTE_STEPS)[number];

export type TasteValues = Readonly<Record<TasteAxis, TasteValue>>;

export interface TasteProfile {
  readonly values: TasteValues;
  /** The row's updated_at: the `tasteKey` of every ranked list (AC-21). */
  readonly updatedAt: string;
}

/** AC-1: every taste starts at Neutral. */
export const NEUTRAL_TASTE_VALUES: TasteValues = {
  sweet: 0,
  sour: 0,
  bitter: 0,
  boozy: 0,
  fruity: 0,
  refreshing: 0,
  creamy: 0,
  spicy: 0,
};

const tasteValueSchema = z
  .number()
  .int()
  .min(-2)
  .max(2)
  .transform((value) => value as TasteValue);

export const tasteValuesSchema = z.object({
  sweet: tasteValueSchema,
  sour: tasteValueSchema,
  bitter: tasteValueSchema,
  boozy: tasteValueSchema,
  fruity: tasteValueSchema,
  refreshing: tasteValueSchema,
  creamy: tasteValueSchema,
  spicy: tasteValueSchema,
});

/** True for one of the eight taste axes (`tags.taste_axis` values, AC-19). */
export function isTasteAxis(value: unknown): value is TasteAxis {
  return typeof value === "string" && (TASTE_AXES as readonly string[]).includes(value);
}

/** AC-9: the tastes the quiz shows; Strong is hidden in mocktails only mode. */
export function visibleTasteAxes(mocktailsOnly: boolean): readonly TasteAxis[] {
  return mocktailsOnly ? TASTE_AXES.filter((axis) => axis !== "boozy") : TASTE_AXES;
}

/** One taste changed; every other value kept. */
export function withTaste(values: TasteValues, axis: TasteAxis, value: TasteValue): TasteValues {
  return { ...values, [axis]: value };
}

/** AC-22: the tastes that differ between two saved states, in quiz order. */
export function changedTastes(previous: TasteValues, next: TasteValues): readonly TasteAxis[] {
  return TASTE_AXES.filter((axis) => previous[axis] !== next[axis]);
}

/** AC-21: the profile query key, per user. */
export function tasteProfileQueryKey(userId: string | null | undefined) {
  return ["taste-profile", userId ?? null] as const;
}

/**
 * AC-21: the taste part of every ranked list query key: the profile's
 * updated_at, or "none" with no profile (and while it loads).
 */
export function tasteKey(profile: TasteProfile | null | undefined): string {
  return profile?.updatedAt ?? "none";
}

export type TasteProfileError = "no_session" | "invalid_values" | "unknown";

export type TasteProfileResult<T> = SaveResult<T, TasteProfileError>;

type TasteProfileRow = Database["public"]["Tables"]["user_taste_profile"]["Row"];

/** A row as a profile; an out of range value (never stored) reads as Neutral. */
export function tasteProfileFromRow(row: TasteProfileRow): TasteProfile {
  const values = Object.fromEntries(
    TASTE_AXES.map((axis) => {
      const parsed = tasteValueSchema.safeParse(row[axis]);
      return [axis, parsed.success ? parsed.data : 0];
    }),
  ) as Record<TasteAxis, TasteValue>;
  return { values, updatedAt: row.updated_at };
}

/** The caller's profile, or null when there is none (RLS scopes the read). */
export async function fetchTasteProfile(
  client: SupabaseClient<Database>,
): Promise<TasteProfileResult<TasteProfile | null>> {
  const { data, error } = await client.from("user_taste_profile").select("*").maybeSingle();
  if (error) return { ok: false, error: "unknown", cause: error };
  return { ok: true, value: data ? tasteProfileFromRow(data) : null };
}

/** AC-3, AC-4: upserts all eight values for the caller. */
export async function saveTasteProfile(
  client: SupabaseClient<Database>,
  values: TasteValues,
): Promise<TasteProfileResult<TasteProfile>> {
  const parsed = tasteValuesSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "invalid_values", cause: parsed.error };

  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) return { ok: false, error: "unknown", cause: sessionError };
  const userId = sessionData.session?.user.id;
  if (!userId) return { ok: false, error: "no_session" };

  const { data, error } = await client
    .from("user_taste_profile")
    .upsert({ user_id: userId, ...parsed.data }, { onConflict: "user_id" })
    .select("*")
    .single();

  if (error) {
    // 23514: a check constraint rejected a value outside -2..2.
    return {
      ok: false,
      error: error.code === "23514" ? "invalid_values" : "unknown",
      cause: error,
    };
  }
  return { ok: true, value: tasteProfileFromRow(data) };
}

/** AC-5: reset deletes the caller's row. */
export async function deleteTasteProfile(
  client: SupabaseClient<Database>,
): Promise<TasteProfileResult<null>> {
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) return { ok: false, error: "unknown", cause: sessionError };
  const userId = sessionData.session?.user.id;
  if (!userId) return { ok: false, error: "no_session" };

  const { error } = await client.from("user_taste_profile").delete().eq("user_id", userId);
  if (error) return { ok: false, error: "unknown", cause: error };
  return { ok: true, value: null };
}

/** AC-4: the editor's autosave debounce. */
export const TASTE_SAVE_DEBOUNCE_MS = 800;
