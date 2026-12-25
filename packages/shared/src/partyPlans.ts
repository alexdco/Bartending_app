// Party plan data access (spec 0072). Every function takes the caller's
// Supabase client; RLS scopes every row to auth.uid(), so no user id is ever
// sent (Value sourcing). Reads throw on error like the other fetchers;
// writes throw too, and partyPlanErrorReason maps a thrown error to the
// expected failures the UI shows inline (limits, a gone plan). Sharing
// (spec 0089) returns explicit results instead, like collections.
// Spec: docs/specs/0072-party-planner/index.md
// Spec: docs/specs/0089-party-plan-sharing/index.md

import type { SupabaseClient } from "@supabase/supabase-js";
import { BATCH_UNITS, DILUTION_LEVELS, type BatchUnit, type DilutionLevel } from "./batch";
import type { Database } from "./database.types";
import type { PartyListSendItem } from "./partyPlan";
import { isShareToken } from "./shareLinks";

export interface PartyPlanSummary {
  id: string;
  name: string;
  /** ISO date (yyyy-mm-dd), or null. */
  partyDate: string | null;
  /** Every drink in the plan, hidden or unavailable ones included (AC-2, AC-4). */
  recipeIds: string[];
  updatedAt: string;
}

export interface PartyPlanDrinkRow {
  recipeId: string;
  createdAt: string;
  servingsOverride: number | null;
  dilutionLevel: DilutionLevel | null;
  customDilutionPercent: number | null;
  /**
   * Spec 0097 AC-11: serve as the mocktail version. A row from an older
   * database or offline cache without the field reads as false.
   */
  asMocktail: boolean;
}

export interface PartyPlan {
  id: string;
  name: string;
  partyDate: string | null;
  guestCount: number;
  drinksPerGuest: number;
  unit: BatchUnit;
  updatedAt: string;
  /**
   * Spec 0089: the live share token, null when sharing is off. A plan
   * restored from an older offline cache without the field reads as null.
   */
  shareToken: string | null;
  /** In drink order: created_at, then recipe_id (AC-5). */
  drinks: PartyPlanDrinkRow[];
}

export interface PartyPlanHeaderFields {
  name: string;
  partyDate: string | null;
  guestCount: number;
  drinksPerGuest: number;
  unit: BatchUnit;
}

export interface PartyPlanDrinkPatch {
  servingsOverride?: number | null;
  dilutionLevel?: DilutionLevel | null;
  customDilutionPercent?: number | null;
  /** Spec 0097 AC-12: the card switch and "Serve the original". */
  asMocktail?: boolean;
}

/**
 * The expected write failures the UI names inline (AC-3, AC-10, AC-16), plus
 * the sharing failures from spec 0089 (sign_in_required, invalid_action).
 */
export type PartyPlanErrorReason =
  | "plan_limit"
  | "drink_limit"
  | "not_found"
  | "invalid"
  | "sign_in_required"
  | "invalid_action"
  | "request_failed";

/** Spec 0089: what the sharing switch does. */
export type PartyPlanSharingAction = "enable" | "disable" | "reset";

/** Spec 0089 Error handling: the expected sharing failures, else unknown. */
export type PartyPlanSharingError = "sign_in_required" | "not_found" | "invalid_action" | "unknown";

export type PartyPlanSharingResult =
  | { readonly ok: true; readonly value: string | null }
  | { readonly ok: false; readonly error: PartyPlanSharingError; readonly cause?: unknown };

/** Spec 0089 AC-2: the plan behind a share token, as a visitor sees it. */
export interface SharedPartyPlan {
  readonly name: string;
  readonly partyDate: string | null;
  readonly guestCount: number;
  readonly drinksPerGuest: number;
  readonly unit: BatchUnit;
  /** The owner's approved display name, else null (the line is left out). */
  readonly ownerDisplayName: string | null;
  /** Set only when the viewer owns the plan (AC-9). */
  readonly ownedPlanId: string | null;
  /** The first available drink, for og:image (AC-7). */
  readonly cover: { readonly id: string; readonly name: string; readonly baseName: string } | null;
  /** In drink order: created_at, then recipe_id; the same shape as the owner's plan. */
  readonly drinks: readonly PartyPlanDrinkRow[];
}

function toUnit(value: string): BatchUnit {
  return (BATCH_UNITS as readonly string[]).includes(value) ? (value as BatchUnit) : "oz";
}

function toDilutionLevel(value: string | null): DilutionLevel | null {
  return value !== null && (DILUTION_LEVELS as readonly string[]).includes(value)
    ? (value as DilutionLevel)
    : null;
}

interface ErrorLike {
  code?: unknown;
  message?: unknown;
}

/** Maps a thrown Supabase error to an expected failure (P0001 limits, P0002 gone, 22023/23514 invalid). */
export function partyPlanErrorReason(error: unknown): PartyPlanErrorReason {
  const { code, message } = (error ?? {}) as ErrorLike;
  const text = typeof message === "string" ? message.trim() : "";
  if (code === "P0001" && text === "sign_in_required") {
    return "sign_in_required";
  }
  if (code === "P0001" && text === "invalid_action") {
    return "invalid_action";
  }
  if (code === "P0001" && text === "not_found") {
    return "not_found";
  }
  if (code === "P0001" && text.includes("party_plan_drink_limit")) {
    return "drink_limit";
  }
  if (code === "P0001" && text.includes("party_plan_limit")) {
    return "plan_limit";
  }
  if (code === "P0002") {
    return "not_found";
  }
  if (code === "22023" || code === "23514") {
    return "invalid";
  }
  return "request_failed";
}

export async function fetchPartyPlans(
  client: SupabaseClient<Database>,
): Promise<PartyPlanSummary[]> {
  const { data, error } = await client
    .from("party_plans")
    .select("id, name, party_date, updated_at, party_plan_drinks(recipe_id)")
    .order("updated_at", { ascending: false })
    .order("id", { ascending: true });

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    partyDate: row.party_date,
    recipeIds: row.party_plan_drinks.map((drink) => drink.recipe_id),
    updatedAt: row.updated_at,
  }));
}

/** One plan with its drinks; null when it does not exist or is not the caller's (AC-15). */
export async function fetchPartyPlan(
  client: SupabaseClient<Database>,
  id: string,
): Promise<PartyPlan | null> {
  const { data, error } = await client
    .from("party_plans")
    .select(
      "id, name, party_date, guest_count, drinks_per_guest, unit, updated_at, share_token, party_plan_drinks(recipe_id, created_at, servings_override, dilution_level, custom_dilution_percent, as_mocktail)",
    )
    .eq("id", id)
    .order("created_at", { referencedTable: "party_plan_drinks", ascending: true })
    .order("recipe_id", { referencedTable: "party_plan_drinks", ascending: true })
    .maybeSingle();

  if (error) {
    throw error;
  }
  if (!data) {
    return null;
  }

  return {
    id: data.id,
    name: data.name,
    partyDate: data.party_date,
    guestCount: data.guest_count,
    drinksPerGuest: data.drinks_per_guest,
    unit: toUnit(data.unit),
    updatedAt: data.updated_at,
    shareToken: data.share_token,
    drinks: data.party_plan_drinks.map(toDrinkRow),
  };
}

interface DrinkRowFields {
  recipe_id: string;
  created_at: string;
  servings_override: number | null;
  dilution_level: string | null;
  custom_dilution_percent: number | string | null;
  as_mocktail?: boolean | null;
}

function toDrinkRow(drink: DrinkRowFields): PartyPlanDrinkRow {
  return {
    recipeId: drink.recipe_id,
    createdAt: drink.created_at,
    servingsOverride: drink.servings_override,
    dilutionLevel: toDilutionLevel(drink.dilution_level),
    customDilutionPercent:
      drink.custom_dilution_percent === null ? null : Number(drink.custom_dilution_percent),
    asMocktail: drink.as_mocktail === true,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nullableNumber(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

/** Reads one element of fetch_shared_party_plan's drinks jsonb; null when malformed. */
function toSharedDrinkRow(value: unknown): PartyPlanDrinkRow | null {
  if (
    !isRecord(value) ||
    typeof value.recipe_id !== "string" ||
    typeof value.created_at !== "string"
  ) {
    return null;
  }
  const custom = value.custom_dilution_percent;
  return toDrinkRow({
    recipe_id: value.recipe_id,
    created_at: value.created_at,
    servings_override: nullableNumber(value.servings_override),
    dilution_level: typeof value.dilution_level === "string" ? value.dilution_level : null,
    custom_dilution_percent:
      typeof custom === "number" || typeof custom === "string" ? custom : null,
    as_mocktail: value.as_mocktail === true,
  });
}

/** Maps a sharing call failure to the errors the switch names (spec 0089 AC-1). */
export function partyPlanSharingError(error: unknown): PartyPlanSharingError {
  const reason = partyPlanErrorReason(error);
  return reason === "sign_in_required" || reason === "not_found" || reason === "invalid_action"
    ? reason
    : "unknown";
}

/** Spec 0089 AC-1: the live token after the change (null after disable). */
export async function setPartyPlanSharing(
  client: SupabaseClient<Database>,
  planId: string,
  action: PartyPlanSharingAction,
): Promise<PartyPlanSharingResult> {
  const { data, error } = await client.rpc("set_party_plan_sharing", {
    p_plan_id: planId,
    p_action: action,
  });
  return error
    ? { ok: false, error: partyPlanSharingError(error), cause: error }
    : { ok: true, value: data ?? null };
}

/**
 * Spec 0089 AC-2, AC-6: the shared plan behind a token; null for every "not
 * available" reason (a malformed token never makes a request). Throws only
 * for network or server failures.
 */
export async function fetchSharedPartyPlan(
  client: SupabaseClient<Database>,
  token: string,
): Promise<SharedPartyPlan | null> {
  if (!isShareToken(token)) {
    return null;
  }
  const { data, error } = await client.rpc("fetch_shared_party_plan", { p_token: token });
  if (error) {
    throw error;
  }
  const row = data?.[0];
  if (!row) {
    return null;
  }
  const drinks: readonly unknown[] = Array.isArray(row.drinks) ? row.drinks : [];
  return {
    name: row.name,
    partyDate: row.party_date ?? null,
    guestCount: row.guest_count,
    drinksPerGuest: row.drinks_per_guest,
    unit: toUnit(row.unit),
    ownerDisplayName: row.owner_display_name ?? null,
    ownedPlanId: row.owned_plan_id ?? null,
    cover:
      row.cover_recipe_id && row.cover_name
        ? {
            id: row.cover_recipe_id,
            name: row.cover_name,
            baseName: row.cover_base_name ?? row.cover_name,
          }
        : null,
    drinks: drinks
      .map(toSharedDrinkRow)
      .filter((drink): drink is PartyPlanDrinkRow => drink !== null),
  };
}

/** Creates a plan; the user id comes from the session through the column default (Value sourcing). */
export async function createPartyPlan(
  client: SupabaseClient<Database>,
  fields: PartyPlanHeaderFields,
): Promise<PartyPlanSummary> {
  const { data, error } = await client
    .from("party_plans")
    .insert({
      name: fields.name.trim(),
      party_date: fields.partyDate,
      guest_count: fields.guestCount,
      drinks_per_guest: fields.drinksPerGuest,
      unit: fields.unit,
    })
    .select("id, name, party_date, updated_at")
    .single();

  if (error) {
    throw error;
  }

  return {
    id: data.id,
    name: data.name,
    partyDate: data.party_date,
    recipeIds: [],
    updatedAt: data.updated_at,
  };
}

export async function updatePartyPlan(
  client: SupabaseClient<Database>,
  id: string,
  patch: Partial<PartyPlanHeaderFields>,
): Promise<void> {
  const { error } = await client
    .from("party_plans")
    .update({
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.partyDate !== undefined ? { party_date: patch.partyDate } : {}),
      ...(patch.guestCount !== undefined ? { guest_count: patch.guestCount } : {}),
      ...(patch.drinksPerGuest !== undefined ? { drinks_per_guest: patch.drinksPerGuest } : {}),
      ...(patch.unit !== undefined ? { unit: patch.unit } : {}),
    })
    .eq("id", id);

  if (error) {
    throw error;
  }
}

export async function deletePartyPlan(client: SupabaseClient<Database>, id: string): Promise<void> {
  const { error } = await client.from("party_plans").delete().eq("id", id);

  if (error) {
    throw error;
  }
}

export interface AddPartyPlanDrinkOptions {
  /** Spec 0097 AC-16: add as the mocktail version. */
  readonly asMocktail?: boolean;
}

/**
 * Spec 0097 AC-16: what "Add to party" did, for its message.
 * - `added`: added as asked (today's message).
 * - `added_original`: the mocktail switch was on, but the drink has no full
 *   mocktail version, so the original went in.
 * - `already_in_plan`: a mocktail add found the drink already there; nothing
 *   changed (its as_mocktail stays).
 */
export type AddToPartyOutcome = "added" | "added_original" | "already_in_plan";

/** How the recipe page asks to add a drink: the mocktail switch and the full version rule. */
export interface AddToPartyRequest {
  readonly mocktailOn: boolean;
  readonly fullVersion: boolean;
}

/** The `asMocktail` to send: only with the switch on and a full mocktail version (AC-16). */
export function addToPartyAsMocktail(request: AddToPartyRequest): boolean {
  return request.mocktailOn && request.fullVersion;
}

/**
 * AC-16: the outcome from the request and `addPartyPlanDrink`'s result. With
 * the switch off, the outcome is always `added`, exactly as before.
 */
export function addToPartyOutcome(
  request: AddToPartyRequest,
  inserted: boolean,
): AddToPartyOutcome {
  if (!request.mocktailOn) {
    return "added";
  }
  if (!inserted) {
    return "already_in_plan";
  }
  return request.fullVersion ? "added" : "added_original";
}

/**
 * Adds a drink; adding one already in the plan is a no op and returns false
 * (AC-3). An existing row is never changed, so its as_mocktail stays.
 */
export async function addPartyPlanDrink(
  client: SupabaseClient<Database>,
  planId: string,
  recipeId: string,
  options: AddPartyPlanDrinkOptions = {},
): Promise<boolean> {
  const { data, error } = await client
    .from("party_plan_drinks")
    .upsert(
      {
        plan_id: planId,
        recipe_id: recipeId,
        // Sent only when true, so a plain add stays exactly as before.
        ...(options.asMocktail === true ? { as_mocktail: true } : {}),
      },
      { onConflict: "plan_id,recipe_id", ignoreDuplicates: true },
    )
    .select("recipe_id");

  if (error) {
    throw error;
  }

  return (data ?? []).length > 0;
}

export async function updatePartyPlanDrink(
  client: SupabaseClient<Database>,
  planId: string,
  recipeId: string,
  patch: PartyPlanDrinkPatch,
): Promise<void> {
  const { error } = await client
    .from("party_plan_drinks")
    .update({
      ...(patch.servingsOverride !== undefined
        ? { servings_override: patch.servingsOverride }
        : {}),
      ...(patch.dilutionLevel !== undefined ? { dilution_level: patch.dilutionLevel } : {}),
      ...(patch.customDilutionPercent !== undefined
        ? { custom_dilution_percent: patch.customDilutionPercent }
        : {}),
      ...(patch.asMocktail !== undefined ? { as_mocktail: patch.asMocktail } : {}),
    })
    .eq("plan_id", planId)
    .eq("recipe_id", recipeId);

  if (error) {
    throw error;
  }
}

export async function removePartyPlanDrink(
  client: SupabaseClient<Database>,
  planId: string,
  recipeId: string,
): Promise<void> {
  const { error } = await client
    .from("party_plan_drinks")
    .delete()
    .eq("plan_id", planId)
    .eq("recipe_id", recipeId);

  if (error) {
    throw error;
  }
}

/** Sends the ticked lines in one atomic call (AC-10); returns the number of rows written. */
export async function sendPartyList(
  client: SupabaseClient<Database>,
  planId: string,
  items: readonly PartyListSendItem[],
): Promise<number> {
  const { data, error } = await client.rpc("send_party_list", {
    p_plan_id: planId,
    p_items: items.map((item) => ({ ...item })),
  });

  if (error) {
    throw error;
  }

  return data ?? 0;
}
