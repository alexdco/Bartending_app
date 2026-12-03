import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { DEFAULT_LOCALE, type Locale } from "./locale";
import type { RecipeSearchResult } from "./recipes";

// Spec 0080: drink of the day and seasonal picks.

const pad2 = (value: number): string => String(value).padStart(2, "0");

// The device's local calendar date as YYYY-MM-DD (spec 0080 AC-2). Uses the
// local getters, never toISOString, which would give the UTC date.
export function toLocalIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

// The homepage daily card (spec 0080 AC-1, AC-2). Null when the pool is
// empty. Throws the Supabase error so TanStack Query sees a failed query;
// the card renders nothing either way (AC-15).
export async function fetchDrinkOfTheDay(
  client: SupabaseClient<Database>,
  {
    localDate,
    locale = DEFAULT_LOCALE,
    mocktailsOnly = false,
  }: { localDate: string; locale?: Locale; mocktailsOnly?: boolean },
): Promise<RecipeSearchResult | null> {
  const { data, error } = await client.rpc("drink_of_the_day", {
    local_date: localDate,
    locale,
    // Mocktails only mode (spec 0063); omitted when false.
    ...(mocktailsOnly ? { mocktails_only: true } : {}),
  });

  if (error) {
    throw error;
  }

  const row = (data ?? [])[0];
  return row
    ? {
        id: row.id,
        name: row.name,
        imageUrl: row.image_url,
        alcoholicStatus: row.alcoholic_status,
        baseName: row.base_name,
      }
    : null;
}
