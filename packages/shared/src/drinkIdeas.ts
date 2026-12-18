import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { missingToolsFromRow, type GearTool, type GlassFamily } from "./gear";
import { DEFAULT_LOCALE, type Locale } from "./locale";

export interface MissingIngredient {
  id: string;
  name: string;
}

export interface DrinkIdeaMatch {
  id: string;
  name: string;
  /** The English recipes.name, only for slugs (spec 0048 AC-9). */
  baseName: string;
  imageUrl: string | null;
  alcoholicStatus: string;
  missingRatio: number;
  missingIngredients: MissingIngredient[];
  /** Spec 0094 AC-7: the tools the user lacks, in order; null without gear or when none. */
  missingTools: readonly GearTool[] | null;
  /** Spec 0075 AC-6: the glass family the user lacks; null without gear. */
  missingGlassFamily: GlassFamily | null;
  /** Spec 0075 AC-11: rows the gear filter removed, before paging. */
  hiddenByGear: number;
  /**
   * Spec 0097 AC-8: which version matched. `mocktail` links to the mocktail
   * version and its missing list names only non alcoholic lines (AC-9).
   */
  version: DrinkIdeaVersion;
}

export type DrinkIdeaVersion = "original" | "mocktail";

/** Spec 0097: a missing or unknown value reads as `original`, so an older database still works. */
export function drinkIdeaVersionFromRow(row: {
  readonly version?: string | null;
}): DrinkIdeaVersion {
  return row.version === "mocktail" ? "mocktail" : "original";
}

export interface DrinkIdeaMatchParams {
  maxRatio?: number;
  pageLimit?: number;
  pageOffset?: number;
  locale?: Locale;
  /** Mocktails only mode (spec 0063): safe recipes only, matched on visible pantry rows. */
  mocktailsOnly?: boolean;
  /** Spec 0075: label and filter by the caller's gear (read in SQL). */
  useGear?: boolean;
}

export const DRINK_IDEAS_PAGE_SIZE = 20;
export const DRINK_IDEAS_MAX_RATIO = 0.25;

export async function fetchDrinkIdeaMatches(
  client: SupabaseClient<Database>,
  {
    maxRatio = DRINK_IDEAS_MAX_RATIO,
    pageLimit = DRINK_IDEAS_PAGE_SIZE,
    pageOffset = 0,
    locale = DEFAULT_LOCALE,
    mocktailsOnly = false,
    useGear = false,
  }: DrinkIdeaMatchParams = {},
): Promise<DrinkIdeaMatch[]> {
  const { data, error } = await client.rpc("match_recipes_to_pantry", {
    max_ratio: maxRatio,
    page_limit: pageLimit,
    page_offset: pageOffset,
    locale,
    // Omitted when false, so adult calls are unchanged (spec 0063 AC-17).
    ...(mocktailsOnly ? { mocktails_only: true } : {}),
    // Spec 0075: omitted when false, so default calls are unchanged (AC-5).
    ...(useGear ? { use_gear: true } : {}),
  });

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    imageUrl: row.image_url,
    alcoholicStatus: row.alcoholic_status,
    baseName: row.base_name,
    missingRatio: row.missing_ratio,
    missingIngredients: (row.missing_ingredients as MissingIngredient[] | null) ?? [],
    missingTools: missingToolsFromRow(row),
    missingGlassFamily: (row.missing_glass_family as GlassFamily | null) ?? null,
    hiddenByGear: row.hidden_by_gear ?? 0,
    version: drinkIdeaVersionFromRow(row),
  }));
}

/**
 * Spec 0075 AC-11: whether the gear filter hid every drink idea. An empty
 * gear filtered page 1 carries no hidden_by_gear row, so this probes the same
 * match without gear (one row). Call it only for an empty page 1 with the
 * filter on. Throws like `fetchDrinkIdeaMatches`.
 */
export async function drinkIdeasHiddenByGear(
  client: SupabaseClient<Database>,
  params: Omit<DrinkIdeaMatchParams, "pageLimit" | "pageOffset" | "useGear">,
): Promise<boolean> {
  const rows = await fetchDrinkIdeaMatches(client, {
    ...params,
    pageLimit: 1,
    pageOffset: 0,
    useGear: false,
  });
  return rows.length > 0;
}

const MISSING_INGREDIENTS_DISPLAY_CAP = 3;

/** The names to show and how many more are hidden, so each app can word the rest. */
export function splitMissingIngredients(names: readonly string[]): {
  readonly shown: readonly string[];
  readonly remaining: number;
} {
  const shown = names.slice(0, MISSING_INGREDIENTS_DISPLAY_CAP);
  return { shown, remaining: names.length - shown.length };
}

export function formatMissingIngredients(names: string[]): string {
  const { shown, remaining } = splitMissingIngredients(names);
  return remaining === 0 ? shown.join(", ") : `${shown.join(", ")} +${remaining} more`;
}
