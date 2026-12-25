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

// The homepage seasonal row size (spec 0080 AC-5).
export const SEASONAL_ROW_SIZE = 10;

export type SeasonalCollectionKind = "season" | "holiday";

export type ActiveSeasonalCollection = {
  readonly slug: string;
  readonly kind: SeasonalCollectionKind;
  readonly name: string;
  readonly description: string;
  readonly recipes: readonly RecipeSearchResult[];
};

// The homepage seasonal row (spec 0080 AC-5, AC-6). Null when no collection
// qualifies for the date and mode. Every row carries the same collection
// fields, so the first one names the collection. Throws the Supabase error
// so TanStack Query sees a failed query; the row renders nothing either way
// (AC-15).
export async function fetchActiveSeasonalCollection(
  client: SupabaseClient<Database>,
  {
    localDate,
    locale = DEFAULT_LOCALE,
    mocktailsOnly = false,
    limit = SEASONAL_ROW_SIZE,
  }: { localDate: string; locale?: Locale; mocktailsOnly?: boolean; limit?: number },
): Promise<ActiveSeasonalCollection | null> {
  const { data, error } = await client.rpc("active_seasonal_collection", {
    local_date: localDate,
    locale,
    page_limit: limit,
    // Mocktails only mode (spec 0063); omitted when false.
    ...(mocktailsOnly ? { mocktails_only: true } : {}),
  });

  if (error) {
    throw error;
  }

  const rows = data ?? [];
  const first = rows[0];
  return first
    ? {
        slug: first.collection_slug,
        kind: first.collection_kind === "holiday" ? "holiday" : "season",
        name: first.collection_name,
        description: first.collection_description,
        recipes: rows.map((row) => ({
          id: row.id,
          name: row.name,
          imageUrl: row.image_url,
          alcoholicStatus: row.alcoholic_status,
          baseName: row.base_name,
        })),
      }
    : null;
}

// The 8 drink minimum lives in the database functions; the page size lives
// here (spec 0080 AC-10: 48 at a time with "Show more").
export const SEASONAL_PAGE_SIZE = 48;

export type SeasonalCollectionSummary = {
  readonly slug: string;
  readonly kind: SeasonalCollectionKind;
  readonly name: string;
  readonly description: string;
  readonly drinkCount: number;
  readonly isActive: boolean;
  /** The current or next window as YYYY-MM-DD; null when none is left. */
  readonly windowStartsOn: string | null;
  readonly windowEndsOn: string | null;
};

const toKind = (kind: string): SeasonalCollectionKind =>
  kind === "holiday" ? "holiday" : "season";

// The web /seasonal index, page existence, and the sitemap (spec 0080 AC-9,
// AC-10, AC-11). Only enabled collections with at least 8 drinks in the full
// catalog; at most one is active (the winner on the server's UTC date, or on
// onDate when given). Throws the Supabase error.
export async function fetchSeasonalCollections(
  client: SupabaseClient<Database>,
  { locale = DEFAULT_LOCALE, onDate }: { locale?: Locale; onDate?: string } = {},
): Promise<readonly SeasonalCollectionSummary[]> {
  const { data, error } = await client.rpc("seasonal_collections_list", {
    locale,
    ...(onDate ? { on_date: onDate } : {}),
  });

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => ({
    slug: row.slug,
    kind: toKind(row.kind),
    name: row.name,
    description: row.description,
    drinkCount: row.drink_count,
    isActive: row.is_active,
    windowStartsOn: row.window_starts_on,
    windowEndsOn: row.window_ends_on,
  }));
}

export type SeasonalCollectionPage = {
  /** The collection name and blurb (mobile screen header); null on an empty page. */
  readonly collection: { readonly name: string; readonly description: string } | null;
  readonly recipes: readonly RecipeSearchResult[];
  /** Every drink in the collection in this mode, for "Show more". */
  readonly totalCount: number;
};

// One page of a collection's drinks by fame_score (spec 0080 AC-10, AC-12,
// AC-14). An empty page with totalCount 0 for an unknown, disabled, or thin
// slug, or a collection with no mocktail safe drinks in the mode. Throws the
// Supabase error.
export async function fetchSeasonalCollectionRecipes(
  client: SupabaseClient<Database>,
  {
    slug,
    locale = DEFAULT_LOCALE,
    mocktailsOnly = false,
    limit = SEASONAL_PAGE_SIZE,
    offset = 0,
  }: {
    slug: string;
    locale?: Locale;
    mocktailsOnly?: boolean;
    limit?: number;
    offset?: number;
  },
): Promise<SeasonalCollectionPage> {
  const { data, error } = await client.rpc("seasonal_collection_recipes", {
    collection_slug: slug,
    locale,
    page_limit: limit,
    page_offset: offset,
    // Mocktails only mode (spec 0063); omitted when false.
    ...(mocktailsOnly ? { mocktails_only: true } : {}),
  });

  if (error) {
    throw error;
  }

  const rows = data ?? [];
  const first = rows[0];
  return {
    collection: first
      ? { name: first.collection_name, description: first.collection_description }
      : null,
    recipes: rows.map((row) => ({
      id: row.id,
      name: row.name,
      imageUrl: row.image_url,
      alcoholicStatus: row.alcoholic_status,
      baseName: row.base_name,
    })),
    totalCount: first?.total_count ?? 0,
  };
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const parseIsoDate = (value: string): Date | null => {
  const match = ISO_DATE.exec(value);
  return match
    ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
    : null;
};

// A collection's window as a short month and day range in the visitor's
// locale, for "In season {range}" (spec 0080 AC-10). Null when either end is
// missing or malformed. Formatted in UTC so the calendar date never shifts
// with the device's time zone.
export function formatSeasonalWindow(
  startsOn: string | null,
  endsOn: string | null,
  locale: Locale,
): string | null {
  const start = startsOn === null ? null : parseIsoDate(startsOn);
  const end = endsOn === null ? null : parseIsoDate(endsOn);
  if (start === null || end === null) {
    return null;
  }

  // formatRange is ES2021 and missing from this package's lib types and some
  // engines, so it is typed as optional and checked at runtime.
  const format: Intl.DateTimeFormat & {
    formatRange?: (startDate: Date, endDate: Date) => string;
  } = new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  // formatRange collapses a shared month ("Dec 1 – 25") in each locale's own
  // style. It adds the years when the range crosses the year end, so those
  // ranges (and engines without formatRange) get both dates joined instead.
  return typeof format.formatRange === "function" && start.getUTCFullYear() === end.getUTCFullYear()
    ? format.formatRange(start, end)
    : `${format.format(start)} – ${format.format(end)}`;
}
