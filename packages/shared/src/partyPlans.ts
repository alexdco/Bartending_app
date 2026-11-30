// Party plan data access (spec 0072). Every function takes the caller's
// Supabase client; RLS scopes every row to auth.uid(), so no user id is ever
// sent (Value sourcing). Reads throw on error like the other fetchers;
// writes throw too, and partyPlanErrorReason maps a thrown error to the
// expected failures the UI shows inline (limits, a gone plan).
// Spec: docs/specs/0072-party-planner/index.md

import type { SupabaseClient } from "@supabase/supabase-js";
import { BATCH_UNITS, DILUTION_LEVELS, type BatchUnit, type DilutionLevel } from "./batch";
import type { Database } from "./database.types";
import type { PartyListSendItem } from "./partyPlan";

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
}

export interface PartyPlan {
  id: string;
  name: string;
  partyDate: string | null;
  guestCount: number;
  drinksPerGuest: number;
  unit: BatchUnit;
  updatedAt: string;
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
}

/** The expected write failures the UI names inline (AC-3, AC-10, AC-16). */
export type PartyPlanErrorReason =
  "plan_limit" | "drink_limit" | "not_found" | "invalid" | "request_failed";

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
  const text = typeof message === "string" ? message : "";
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
      "id, name, party_date, guest_count, drinks_per_guest, unit, updated_at, party_plan_drinks(recipe_id, created_at, servings_override, dilution_level, custom_dilution_percent)",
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
    drinks: data.party_plan_drinks.map((drink) => ({
      recipeId: drink.recipe_id,
      createdAt: drink.created_at,
      servingsOverride: drink.servings_override,
      dilutionLevel: toDilutionLevel(drink.dilution_level),
      customDilutionPercent:
        drink.custom_dilution_percent === null ? null : Number(drink.custom_dilution_percent),
    })),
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

/** Adds a drink; adding one already in the plan is a no op and returns false (AC-3). */
export async function addPartyPlanDrink(
  client: SupabaseClient<Database>,
  planId: string,
  recipeId: string,
): Promise<boolean> {
  const { data, error } = await client
    .from("party_plan_drinks")
    .upsert(
      { plan_id: planId, recipe_id: recipeId },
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
