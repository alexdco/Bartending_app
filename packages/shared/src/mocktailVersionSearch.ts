// Mocktail version beyond the recipe page (spec 0097). Data access for the
// search chip's availability (AC-5).
// Spec: docs/specs/0097-mocktail-version-beyond-recipe-page/index.md

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

/** AC-5: true when any recipe has a full mocktail version. Throws the RPC error. */
export async function fetchMocktailVersionAvailable(
  client: SupabaseClient<Database>,
): Promise<boolean> {
  const { data, error } = await client.rpc("mocktail_version_available");
  if (error) {
    throw error;
  }
  return data === true;
}
