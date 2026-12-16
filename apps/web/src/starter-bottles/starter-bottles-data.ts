import { cache } from "react";
import {
  buildStarterKit,
  fetchStarterKitCatalog,
  type Database,
  type Locale,
  type StarterKit,
} from "@bartendingapp/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabasePublic } from "@/lib/supabase-public";

// Server only read for the public /best-starter-bottles page (spec 0095).
// The same greedy pick as the personal kit (spec 0077) over the full bar
// catalog with an empty pantry, so the two lists can never drift (AC-2).
// Throws on a Supabase error (AC-13): a failed background rebuild keeps the
// last good page instead of caching an empty one.

/** The bar kit for an empty pantry, read with the given client. */
export async function loadStarterBottles(
  client: SupabaseClient<Database>,
  locale: Locale,
): Promise<StarterKit> {
  const catalog = await fetchStarterKitCatalog(client, { locale });
  return buildStarterKit({ catalog, pantryIngredientIds: [], locale });
}

/**
 * One read per locale per render: generateMetadata does not need it, but the
 * page and any later reader share it, since the RPC is a POST Next won't memoize.
 */
export const getStarterBottles = cache((locale: Locale) =>
  loadStarterBottles(supabasePublic, locale),
);
