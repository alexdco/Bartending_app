import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { missingToolsFromRow, type GearTool, type GlassFamily } from "./gear";
import { DEFAULT_LOCALE, type Locale } from "./locale";

export interface MissingIngredient {
  id: string;
  name: string;
  /**
   * A reviewed swap for it that the caller owns, localized; null when none
   * or on an older database (spec 0111 AC-8). A label only: never matched on.
   */
  ownedSwap: { readonly id: string; readonly name: string } | null;
}

/**
 * Maps a `missing_ingredients` jsonb list. Malformed items are dropped and a
 * missing or malformed `owned_swap` reads as null (spec 0111 invariants).
 */
export function toMissingIngredients(raw: unknown): MissingIngredient[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.flatMap((item: unknown): MissingIngredient[] => {
    if (item === null || typeof item !== "object") {
      return [];
    }
    const row = item as Record<string, unknown>;
    if (typeof row.id !== "string" || typeof row.name !== "string") {
      return [];
    }
    const swap = row.owned_swap as Record<string, unknown> | null | undefined;
    const ownedSwap =
      swap !== null &&
      typeof swap === "object" &&
      typeof swap.id === "string" &&
      typeof swap.name === "string"
        ? { id: swap.id, name: swap.name }
        : null;
    return [{ id: row.id, name: row.name, ownedSwap }];
  });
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
    missingIngredients: toMissingIngredients(row.missing_ingredients),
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

/** One shown missing ingredient: its name, and the owned swap's name for "(you have X)". */
export interface MissingIngredientPart {
  readonly name: string;
  readonly ownedSwapName: string | null;
}

/**
 * The capped missing list for a recipe card (spec 0111 AC-9). The cap counts
 * ingredients, so a "(you have X)" label never pushes a name into "+N more".
 * Each app words the shown names and the remaining count itself.
 */
export function missingIngredientParts(items: readonly MissingIngredient[]): {
  readonly shown: readonly MissingIngredientPart[];
  readonly remaining: number;
} {
  const shown = items.slice(0, MISSING_INGREDIENTS_DISPLAY_CAP).map((item) => ({
    name: item.name,
    ownedSwapName: item.ownedSwap?.name ?? null,
  }));
  return { shown, remaining: items.length - shown.length };
}
