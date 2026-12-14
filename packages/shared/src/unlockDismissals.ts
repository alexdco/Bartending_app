import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { DEFAULT_LOCALE } from "./locale";
import type { UnlockIngredientsParams } from "./unlockIngredients";

/** Spec 0093: one hidden ingredient in the "Hidden (N)" list (AC-8). */
export interface UnlockDismissal {
  readonly ingredientId: string;
  readonly name: string;
  /** Drinks it would finish today; null when it would not rank. */
  readonly unlockCount: number | null;
  readonly dismissedAt: string;
}

/** The hidden list, ordered most recently hidden first (AC-8). */
export async function fetchUnlockDismissals(
  client: SupabaseClient<Database>,
  { locale = DEFAULT_LOCALE, mocktailsOnly = false }: UnlockIngredientsParams = {},
): Promise<readonly UnlockDismissal[]> {
  const { data, error } = await client.rpc("list_unlock_dismissals", {
    locale,
    // Omitted when false, as the ranking does (spec 0063 AC-17).
    ...(mocktailsOnly ? { mocktails_only: true } : {}),
  });

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => ({
    ingredientId: row.ingredient_id,
    name: row.name,
    unlockCount: row.unlock_count,
    dismissedAt: row.dismissed_at,
  }));
}

async function sessionUserId(client: SupabaseClient<Database>, action: string): Promise<string> {
  const { data, error } = await client.auth.getSession();

  if (error) {
    throw error;
  }

  const userId = data.session?.user.id;

  if (!userId) {
    throw new Error(`No active session; cannot ${action}.`);
  }

  return userId;
}

/**
 * Hides an ingredient from the unlock ranking (AC-2). A second hide is a no
 * op: `ignoreDuplicates` must stay, since `unlock_dismissals` has no update
 * policy, so a conflict update would be refused.
 */
export async function dismissUnlockIngredient(
  client: SupabaseClient<Database>,
  ingredientId: string,
): Promise<void> {
  const userId = await sessionUserId(client, "hide an unlock suggestion");

  const { error } = await client
    .from("unlock_dismissals")
    .upsert(
      { user_id: userId, ingredient_id: ingredientId },
      { onConflict: "user_id,ingredient_id", ignoreDuplicates: true },
    );

  if (error) {
    throw error;
  }
}

/** Brings a hidden ingredient back into the ranking (AC-4, AC-9). */
export async function restoreUnlockIngredient(
  client: SupabaseClient<Database>,
  ingredientId: string,
): Promise<void> {
  const userId = await sessionUserId(client, "restore an unlock suggestion");

  const { error } = await client
    .from("unlock_dismissals")
    .delete()
    .eq("user_id", userId)
    .eq("ingredient_id", ingredientId);

  if (error) {
    throw error;
  }
}
