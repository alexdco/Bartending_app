import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { localDateString, parseMadeOn } from "./recipeJournal";

// Homemade syrup tracker (spec 0082). Everything here is pure except the two
// writes at the bottom, which take the client as their first argument.

/**
 * Safe windows in days, by kind and variant (spec 0082 AC-4, spec 0098 AC-2).
 * The keys are the twin of the `ingredients.syrup_kind` check list in
 * supabase/migrations/20261219120000_more_syrup_kinds.sql, and the kinds with
 * a `rich` key are the twin of that migration's trigger rule, both pinned by
 * supabase/tests/homemade_syrup_check.sql and homemadeSyrup.test.ts. The key
 * order is the admin select's order.
 *
 * Sources:
 * - simple 30 (1:1) and 180 (rich 2:1), grenadine 7: the fact checked Learn
 *   article (spec 0033).
 * - honey 14: shortened from a proposed 30. Difford's Guide advises mixing
 *   only a few days' worth; no reputable source backs a month. Amoretti
 *   ("How to Store Flavored Syrups") also gives 1:1 "2 weeks".
 * - honey rich 28 (2:1 or 3:1): Amoretti, rich 2:1 "4 weeks". The six month
 *   rich figures are about cane sugar, not honey.
 * - orgeat 14: PUNCH "Orgeat" recipe, "up to 2 weeks" refrigerated.
 * - flavored 7: Ask Extension (refrigeration only, no figure) and Tasting
 *   Table (freshest the first week); the short end for fruit and herbs.
 * - shrub 28: Ask Extension FAQ 924636, quoting the North Central Region Food
 *   Safety Extension Network (2025), "used within 4-6 weeks"; the low end.
 * Full citations: docs/specs/0082-homemade-syrup-tracker/rationale.md and
 * docs/specs/0098-more-syrup-kinds-learn-coverage/rationale.md, "Window
 * sources". A source may shorten a window; a longer one needs the engineer's
 * sign off (spec 0082 AC-14, spec 0098 AC-9).
 */
export const SYRUP_KINDS = {
  simple: { standard: 30, rich: 180 },
  grenadine: { standard: 7 },
  honey: { standard: 14, rich: 28 },
  orgeat: { standard: 14 },
  flavored: { standard: 7 },
  shrub: { standard: 28 },
} as const satisfies Readonly<Record<string, Readonly<Partial<Record<SyrupVariant, number>>>>>;

export type SyrupKind = keyof typeof SYRUP_KINDS;
export type SyrupVariant = "standard" | "rich";

export const SYRUP_KIND_LIST = Object.keys(SYRUP_KINDS) as readonly SyrupKind[];
export const SYRUP_VARIANTS = ["standard", "rich"] as const satisfies readonly SyrupVariant[];

const hasOwn = (object: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(object, key);

export const isSyrupKind = (value: unknown): value is SyrupKind =>
  typeof value === "string" && hasOwn(SYRUP_KINDS, value);

/** Whether a kind offers a variant (rich is on simple and honey). */
export const isVariantFor = (kind: SyrupKind, variant: unknown): variant is SyrupVariant =>
  typeof variant === "string" && hasOwn(SYRUP_KINDS[kind], variant);

/** The variants a kind offers, in display order. */
export const syrupVariantsFor = (kind: SyrupKind): readonly SyrupVariant[] =>
  SYRUP_VARIANTS.filter((variant) => isVariantFor(kind, variant));

/** Whether the date editor shows the Type choice for a kind (spec 0098 AC-3). */
export const syrupHasTypeChoice = (kind: SyrupKind): boolean => syrupVariantsFor(kind).length > 1;

/**
 * The Learn article the date editor links to (spec 0098 AC-8). The route
 * resolves by the id, so a later title change still opens the right page.
 */
export const SYRUP_STORAGE_ARTICLE = {
  id: "73be1b10-c078-414f-a12f-1c18da1e8346",
  title: "Simple Syrup and Other Bar Syrups, Explained",
  category: "other",
} as const;

/** The window in days; a variant the kind lacks reads as standard. */
export function syrupWindowDays(kind: SyrupKind, variant: SyrupVariant): number {
  const windows: Readonly<Partial<Record<SyrupVariant, number>>> = SYRUP_KINDS[kind];
  return windows[variant] ?? SYRUP_KINDS[kind].standard;
}

// ---------------------------------------------------------------------------
// Calendar days. Dates are `YYYY-MM-DD` strings in the user's local day.

const DAY_MS = 86_400_000;

const pad = (value: number, width: number) => String(value).padStart(width, "0");

/**
 * The device's local calendar day, from the local getters (never
 * toISOString). The same rule as the recipe journal's "today".
 */
export const localToday: (now: Date) => string = localDateString;

/** Local midnight of a `YYYY-MM-DD` day, for native date pickers; null if invalid. */
export function localDateFromIso(value: string): Date | null {
  const parts = parseMadeOn(value);
  return parts ? new Date(parts.year, parts.month - 1, parts.day) : null;
}

/** UTC midnight milliseconds for a real `YYYY-MM-DD` date, else null. */
function isoDateToUtcMs(value: string): number | null {
  // parseMadeOn rejects malformed strings and days that roll over (2026-02-30).
  const parts = parseMadeOn(value);
  return parts ? Date.UTC(parts.year, parts.month - 1, parts.day) : null;
}

export const isIsoDate = (value: string): boolean => isoDateToUtcMs(value) !== null;

/** Whole calendar days from `from` to `to`; daylight saving never skews it. */
export function daysBetween(from: string, to: string): number {
  const fromMs = isoDateToUtcMs(from);
  const toMs = isoDateToUtcMs(to);
  if (fromMs === null || toMs === null) {
    throw new RangeError(`Not a YYYY-MM-DD date: ${fromMs === null ? from : to}`);
  }
  return Math.round((toMs - fromMs) / DAY_MS);
}

/** A `YYYY-MM-DD` date moved by whole days. */
export function shiftIsoDate(value: string, days: number): string {
  const ms = isoDateToUtcMs(value);
  if (ms === null) throw new RangeError(`Not a YYYY-MM-DD date: ${value}`);
  const date = new Date(ms + days * DAY_MS);
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1, 2)}-${pad(date.getUTCDate(), 2)}`;
}

/** How far back a date made may go, in days (AC-2). */
export const MAX_BATCH_AGE_DAYS = 365;

export type MadeOnValidation = "ok" | "invalid_format" | "in_future" | "too_old";

/** The editor's strict local rule: `today − 365 ≤ madeOn ≤ today`, both inclusive. */
export function validateMadeOn(madeOn: string, today: string): MadeOnValidation {
  if (!isIsoDate(madeOn)) return "invalid_format";
  const ageDays = daysBetween(madeOn, today);
  if (ageDays < 0) return "in_future";
  if (ageDays > MAX_BATCH_AGE_DAYS) return "too_old";
  return "ok";
}

// ---------------------------------------------------------------------------
// Freshness (AC-4). Derived at read time, never stored.

export type SyrupState = "fresh" | "use_soon" | "past";

export interface SyrupFreshness {
  readonly state: SyrupState;
  /** Whole days since it was made; a date one day ahead clamps to 0. */
  readonly ageDays: number;
  readonly windowDays: number;
  readonly daysLeft: number;
}

/** The Use soon band: the last 20% of the window, at least one day. */
export const useSoonDays = (windowDays: number): number => Math.max(1, Math.ceil(windowDays * 0.2));

export function syrupFreshness(
  madeOn: string,
  kind: SyrupKind,
  variant: SyrupVariant,
  today: string,
): SyrupFreshness {
  const ageDays = Math.max(0, daysBetween(madeOn, today));
  const windowDays = syrupWindowDays(kind, variant);
  const daysLeft = windowDays - ageDays;
  const state: SyrupState =
    daysLeft <= 0 ? "past" : daysLeft <= useSoonDays(windowDays) ? "use_soon" : "fresh";
  return { state, ageDays, windowDays, daysLeft };
}

// ---------------------------------------------------------------------------
// The pantry row's syrup data.

export interface HomemadeBatch {
  readonly madeOn: string;
  readonly variant: SyrupVariant;
}

export interface PantrySyrup {
  readonly kind: SyrupKind;
  readonly batch: HomemadeBatch | null;
}

/**
 * Maps fetch_pantry_items' flat syrup columns. An unknown or null kind gives
 * null (AC-18). A stored variant the current kind lacks (rich left over after
 * an admin changes a kind away from simple) reads as standard.
 */
export function pantrySyrupFromRow(row: {
  readonly syrup_kind: string | null;
  readonly made_on: string | null;
  readonly variant: string | null;
}): PantrySyrup | null {
  if (!isSyrupKind(row.syrup_kind)) return null;
  const kind = row.syrup_kind;
  if (row.made_on === null || !isIsoDate(row.made_on)) return { kind, batch: null };
  return {
    kind,
    batch: {
      madeOn: row.made_on,
      variant: isVariantFor(kind, row.variant) ? row.variant : "standard",
    },
  };
}

/**
 * Returns the list with one row's batch replaced, for optimistic updates.
 * Rows without syrup data are left alone.
 */
export function withSyrupBatch<
  T extends { readonly ingredientId: string; readonly syrup: PantrySyrup | null },
>(items: readonly T[], ingredientId: string, batch: HomemadeBatch | null): T[] {
  return items.map((item) =>
    item.ingredientId === ingredientId && item.syrup !== null
      ? { ...item, syrup: { ...item.syrup, batch } }
      : item,
  );
}

export interface PastWindowSyrup<T> {
  readonly item: T;
  readonly kind: SyrupKind;
  readonly batch: HomemadeBatch;
  readonly freshness: SyrupFreshness;
}

/** Tracked rows past their window, most overdue first, then by name (AC-5). */
export function pastWindowSyrups<
  T extends { readonly name: string; readonly syrup: PantrySyrup | null },
>(items: readonly T[], today: string): PastWindowSyrup<T>[] {
  return items
    .flatMap((item): PastWindowSyrup<T>[] => {
      const batch = item.syrup?.batch;
      if (!item.syrup || !batch) return [];
      const freshness = syrupFreshness(batch.madeOn, item.syrup.kind, batch.variant, today);
      return freshness.state === "past" ? [{ item, kind: item.syrup.kind, batch, freshness }] : [];
    })
    .sort(
      (a, b) =>
        a.freshness.daysLeft - b.freshness.daysLeft || a.item.name.localeCompare(b.item.name),
    );
}

/** Counts for the warning analytics event (AC-16). */
export function syrupStateCounts(
  items: readonly { readonly syrup: PantrySyrup | null }[],
  today: string,
): { readonly pastCount: number; readonly soonCount: number } {
  return items.reduce(
    (counts, { syrup }) => {
      if (!syrup?.batch) return counts;
      const { state } = syrupFreshness(syrup.batch.madeOn, syrup.kind, syrup.batch.variant, today);
      return {
        pastCount: counts.pastCount + (state === "past" ? 1 : 0),
        soonCount: counts.soonCount + (state === "use_soon" ? 1 : 0),
      };
    },
    { pastCount: 0, soonCount: 0 },
  );
}

// ---------------------------------------------------------------------------
// Writes (AC-10). Explicit errors, never a throw for an expected failure.

export type HomemadeBatchError =
  "not_in_pantry" | "not_a_syrup" | "invalid_variant" | "invalid_date" | "no_session" | "unknown";

export type HomemadeBatchResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: HomemadeBatchError; readonly cause?: unknown };

const TRIGGER_KEYS = ["not_a_syrup", "invalid_variant", "invalid_date"] as const;

/** Maps a Postgres error from a batch write to its key (spec 0082 error mapping). */
export function homemadeBatchErrorFromPostgres(error: {
  readonly code?: string;
  readonly message?: string;
}): HomemadeBatchError {
  if (error.code === "23503") return "not_in_pantry";
  if (error.code === "23514") {
    const message = error.message ?? "";
    const key = TRIGGER_KEYS.find((candidate) => candidate === message);
    if (key) return key;
    return message.includes("homemade_batches_variant_check") ? "invalid_variant" : "unknown";
  }
  return "unknown";
}

export interface HomemadeBatchInput {
  readonly ingredientId: string;
  readonly madeOn: string;
  readonly variant?: SyrupVariant;
}

/** Records or replaces the caller's batch for one pantry row. */
export async function setHomemadeBatch(
  client: SupabaseClient<Database>,
  { ingredientId, madeOn, variant = "standard" }: HomemadeBatchInput,
): Promise<HomemadeBatchResult> {
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) return { ok: false, error: "unknown", cause: sessionError };
  const userId = sessionData.session?.user.id;
  if (!userId) return { ok: false, error: "no_session" };

  const { error } = await client
    .from("homemade_batches")
    .upsert(
      { user_id: userId, ingredient_id: ingredientId, made_on: madeOn, variant },
      { onConflict: "user_id,ingredient_id" },
    );

  return error
    ? { ok: false, error: homemadeBatchErrorFromPostgres(error), cause: error }
    : { ok: true };
}

// ---------------------------------------------------------------------------
// Admin (AC-12).

export type SyrupKindAdminError = "not_admin" | "invalid_kind" | "not_found" | "unknown";

export type SyrupKindAdminResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: SyrupKindAdminError; readonly cause?: unknown };

const ADMIN_KEYS = ["not_admin", "invalid_kind", "not_found"] as const;

/** Maps admin_set_ingredient_syrup_kind's raised message keys. */
export function syrupKindAdminErrorFromPostgres(error: {
  readonly message?: string;
}): SyrupKindAdminError {
  return ADMIN_KEYS.find((key) => key === error.message) ?? "unknown";
}

/** Sets or clears (null) an ingredient's syrup kind; is_admin is checked in the RPC. */
export async function setIngredientSyrupKind(
  client: SupabaseClient<Database>,
  ingredientId: string,
  kind: SyrupKind | null,
): Promise<SyrupKindAdminResult> {
  const { error } = await client.rpc("admin_set_ingredient_syrup_kind", {
    p_ingredient_id: ingredientId,
    // The generated Args type marks p_kind non null; null clears the kind.
    p_kind: kind as string,
  });
  return error
    ? { ok: false, error: syrupKindAdminErrorFromPostgres(error), cause: error }
    : { ok: true };
}

/** Deletes the caller's batch for one row ("Not homemade"); deleting nothing succeeds. */
export async function deleteHomemadeBatch(
  client: SupabaseClient<Database>,
  ingredientId: string,
): Promise<HomemadeBatchResult> {
  const { error } = await client
    .from("homemade_batches")
    .delete()
    .eq("ingredient_id", ingredientId);

  return error ? { ok: false, error: "unknown", cause: error } : { ok: true };
}
