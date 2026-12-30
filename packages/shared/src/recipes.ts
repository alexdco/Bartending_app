import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, isSupportedLocale, type Locale } from "./locale";
import { toRecognizedUnit, validAmountMax, type RecognizedUnit } from "./units";
import {
  isAlcoholicCategory,
  isIngredientCategory,
  type IngredientCategory,
} from "./ingredientCategory";
import { toAllergenList, type Allergen } from "./allergens";
import { isDrinkStyle, type DrinkStyle } from "./drinkStyle";
import { parseRecipeFoodPairings, type RecipeFoodPairing } from "./foodPairings";
import {
  toRecipeBasedOn,
  toRecipeCredit,
  type RecipeBasedOn,
  type RecipeCredit,
} from "./submissions/credit";
import { isCreatorPublicId } from "./creatorPublicId";
import { missingToolsFromRow, type GearTool, type GlassFamily } from "./gear";

/**
 * The search page's status chips. "cocktail": alcoholic or optional alcohol.
 * "mocktail": non alcoholic, or a drink with a full mocktail version (shown as
 * that version, see isMocktailVersionResult). search_recipes still accepts the
 * older raw statuses for shipped mobile builds.
 */
export type AlcoholicStatusFilter = "cocktail" | "mocktail";

export const ALCOHOLIC_STATUS_FILTERS: readonly AlcoholicStatusFilter[] = ["cocktail", "mocktail"];

/**
 * Under the Mocktail filter, a result that is not itself non alcoholic is
 * there for its full mocktail version, so its card shows and opens that.
 */
export function isMocktailVersionResult(
  statusFilter: AlcoholicStatusFilter | null,
  alcoholicStatus: string,
): boolean {
  return statusFilter === "mocktail" && alcoholicStatus !== "non_alcoholic";
}

/** The values recipes.method may hold (spec 0054 AC-8, enforced by recipes_method_check). */
export const RECIPE_METHODS = ["shake", "stir", "build", "blend", "layer"] as const;

export type RecipeMethod = (typeof RECIPE_METHODS)[number];

export function isRecipeMethod(value: unknown): value is RecipeMethod {
  return typeof value === "string" && (RECIPE_METHODS as readonly string[]).includes(value);
}

/** Narrows a stored method: anything outside the five values reads as null. */
export function toRecipeMethod(raw: unknown): RecipeMethod | null {
  return isRecipeMethod(raw) ? raw : null;
}

export interface RecipeSearchResult {
  id: string;
  name: string;
  /** The English recipes.name, only for slugs (spec 0048 AC-9). */
  baseName: string;
  imageUrl: string | null;
  alcoholicStatus: string;
}

/** Spec 0075: what a list function says about the caller's gear for one row. */
export interface RecipeGearLabels {
  /**
   * The tools the recipe needs and the user lacks, in order: method tool,
   * strainer, muddler (spec 0094 AC-6, AC-7); null when none is missing.
   */
  readonly missingTools: readonly GearTool[] | null;
  /** The recipe's glass family when the user lacks it (AC-6), else null. */
  readonly missingGlassFamily: GlassFamily | null;
  /** Rows the gear filter removed from the whole result (AC-11); 0 when off. */
  readonly hiddenByGear: number;
}

export type GearLabelledSearchResult = RecipeSearchResult & RecipeGearLabels;

/**
 * Search result order (spec 0061). "popular": best match, then famous drinks
 * first. "az": match group, then the displayed name in the locale's alphabet.
 * "for_you" (spec 0081 AC-10): match group, then the caller's taste score,
 * then Popular's order. The same values are used in SQL, the web URL, and
 * analytics.
 */
export const SEARCH_SORTS = ["popular", "az", "for_you"] as const;

export type SearchSort = (typeof SEARCH_SORTS)[number];

export const DEFAULT_SEARCH_SORT: SearchSort = "popular";

/** Reads a sort from any value (URL param, storage): an unknown value is Popular. */
export function parseSearchSort(raw: unknown): SearchSort {
  return raw === "az" || raw === "for_you" ? raw : DEFAULT_SEARCH_SORT;
}

export interface RecipeSearchParams {
  query?: string;
  statusFilter?: AlcoholicStatusFilter | null;
  pageLimit?: number;
  pageOffset?: number;
  locale?: Locale;
  sort?: SearchSort;
  /** Mocktails only mode (spec 0063): only mocktail safe recipes, filtered in SQL. */
  mocktailsOnly?: boolean;
  /** Spec 0075: label and filter by the caller's gear (read in SQL). */
  useGear?: boolean;
  /** Spec 0097 AC-3: only recipes with a full mocktail version, filtered in SQL. */
  mocktailVersionOnly?: boolean;
}

export const RECIPE_SEARCH_PAGE_SIZE = 20;

export async function searchRecipes(
  client: SupabaseClient<Database>,
  {
    query = "",
    statusFilter = null,
    pageLimit = RECIPE_SEARCH_PAGE_SIZE,
    pageOffset = 0,
    locale = DEFAULT_LOCALE,
    sort = DEFAULT_SEARCH_SORT,
    mocktailsOnly = false,
    useGear = false,
    mocktailVersionOnly = false,
  }: RecipeSearchParams = {},
): Promise<GearLabelledSearchResult[]> {
  const { data, error } = await client.rpc("search_recipes", {
    query,
    status_filter: statusFilter ?? undefined,
    page_limit: pageLimit,
    page_offset: pageOffset,
    locale,
    sort_order: sort,
    // Omitted when false, so adult calls send exactly the arguments they did
    // before spec 0063 (AC-17).
    ...(mocktailsOnly ? { mocktails_only: true } : {}),
    // Spec 0075: omitted when false, so default calls are unchanged (AC-5).
    ...(useGear ? { use_gear: true } : {}),
    // Spec 0097 AC-5: sent only when true, so no request carries it while the
    // chip is unavailable.
    ...(mocktailVersionOnly ? { mocktail_version_only: true } : {}),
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
    missingTools: missingToolsFromRow(row),
    missingGlassFamily: (row.missing_glass_family as GlassFamily | null) ?? null,
    hiddenByGear: row.hidden_by_gear ?? 0,
  }));
}

/**
 * Spec 0075 AC-11: whether the gear filter hid every match. When the gear
 * filtered page 1 is empty, the function returns no rows to carry
 * `hidden_by_gear`, so this probes the same search without gear (one row).
 * Any row back means gear hid at least one match. Call it only for an empty
 * page 1 with the filter on. Throws like `searchRecipes`.
 */
export async function searchHiddenByGear(
  client: SupabaseClient<Database>,
  params: Omit<RecipeSearchParams, "pageLimit" | "pageOffset" | "useGear">,
): Promise<boolean> {
  const rows = await searchRecipes(client, {
    ...params,
    pageLimit: 1,
    pageOffset: 0,
    useGear: false,
  });
  return rows.length > 0;
}

export interface RecipeSitemapEntry {
  id: string;
  /** Locale resolved name per supported locale, falling back to the English name (AC-2). */
  namesByLocale: Record<Locale, string>;
}

/**
 * One direct query joining recipes to recipe_translations, rather than
 * fetch_recipe_detail per recipe per locale: sitemap generation reads every
 * recipe in every locale at once, not one recipe for one caller (spec 0020).
 */
export async function listAllRecipesForSitemap(
  client: SupabaseClient<Database>,
): Promise<RecipeSitemapEntry[]> {
  const { data, error } = await client
    .from("recipes")
    .select("id, name, recipe_translations ( locale, name )")
    .is("deleted_at", null);

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => {
    const namesByLocale = Object.fromEntries(
      SUPPORTED_LOCALES.map((locale) => [locale, row.name]),
    ) as Record<Locale, string>;

    for (const translation of row.recipe_translations) {
      if (translation.locale !== DEFAULT_LOCALE) {
        namesByLocale[translation.locale as Locale] = translation.name;
      }
    }

    return { id: row.id, namesByLocale };
  });
}

/** What a non alcoholic ingredient adds to a drink's volume (spec 0078 AC-9). */
export const VOLUME_ROLES = ["liquid", "garnish"] as const;
export type VolumeRole = (typeof VOLUME_ROLES)[number];

/** An unknown or missing role reads as null (not reviewed). */
export function toVolumeRole(raw: unknown): VolumeRole | null {
  return (VOLUME_ROLES as readonly unknown[]).includes(raw) ? (raw as VolumeRole) : null;
}

/** A reviewed ABV from 0 to 100, else null (not reviewed). */
export function toAbv(raw: unknown): number | null {
  const value = typeof raw === "string" ? Number(raw) : raw;
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100
    ? value
    : null;
}

export interface RecipeIngredientDetail {
  ingredientId: string;
  name: string;
  measure: string | null;
  sortOrder: number;
  /** Null when `measure` could not be parsed into a number + recognized unit (AC-3). */
  amountValue: number | null;
  /** The high end of a range ("2-3 oz"), always above amountValue; null for a single amount (spec 0054). */
  amountMaxValue: number | null;
  amountUnit: RecognizedUnit | null;
  /** Null until the ingredient is Haiku classified (spec 0022, AC-4, AC-9). */
  category: IngredientCategory | null;
  /** Always on hand (Ice, Water): no pantry or shopping list buttons (spec 0036, AC-10). */
  isStaple: boolean;
  /** Null = not reviewed yet, empty = reviewed, none (spec 0043, AC-6). */
  allergens: readonly Allergen[] | null;
  /**
   * An alcoholic line whose swaps were reviewed after non alcoholic options
   * existed (spec 0076 AC-6, AC-14). Always false on a non alcoholic line.
   */
  swapsReviewed: boolean;
  /** Up to 3 non alcoholic swaps, ascending rank; empty on a non alcoholic line (spec 0076). */
  naSwaps: readonly NaSwap[];
  /**
   * Every reviewed swap for home users, ascending rank, up to 5, any category
   * (spec 0111 AC-1). Empty for an unreviewed ingredient, a staple, a version
   * line, or an older payload without the field (AC-13).
   */
  swaps: readonly HomeSwap[];
  /**
   * Reviewed ABV of the ingredient; null = not reviewed. Read only on
   * alcoholic lines (spec 0078 AC-9).
   */
  abv: number | null;
  /** Liquid or garnish; null = not reviewed. Read only on non alcoholic lines (spec 0078 AC-9). */
  volumeRole: VolumeRole | null;
  /**
   * A person reviewed this line and it truly has no fixed amount (spec 0096
   * AC-4). Read only on alcoholic lines with no usable volume.
   */
  noMeasureReviewed: boolean;
}

/** One non alcoholic swap for an alcoholic recipe line (spec 0076 AC-14). */
export interface NaSwap {
  readonly substituteIngredientId: string;
  /** Localized by the RPC, English fallback. */
  readonly name: string;
  readonly ratio: number;
  /** Localized when its translation is current, else English; null when none. */
  readonly note: string | null;
  /** Never alcoholic: alcoholic or unclassified swaps are dropped when mapping. */
  readonly category: IngredientCategory;
  /** Null = not reviewed yet: the UI shows "check allergens". */
  readonly allergens: readonly Allergen[] | null;
}

/**
 * One reviewed swap for a recipe line, as home users see it (spec 0111 AC-1).
 * The same shape as NaSwap except the category may be alcoholic or null, so
 * the alcohol rule is applied when picking, never when mapping.
 */
export interface HomeSwap {
  readonly substituteIngredientId: string;
  /** Localized by the RPC, English fallback. */
  readonly name: string;
  readonly ratio: number;
  /** Localized when its translation is current, else English; null when none. */
  readonly note: string | null;
  /** Null = not classified yet, or unknown: counts as alcoholic (spec 0065 AC-6). */
  readonly category: IngredientCategory | null;
  /** Null = not reviewed yet: the UI shows "check allergens". */
  readonly allergens: readonly Allergen[] | null;
}

/** The swap table's own rank check caps rows per ingredient at 5 (spec 0065). */
export const HOME_SWAP_ROW_LIMIT = 5;

/**
 * Maps a line's `swaps` (spec 0111 API surface). Fails closed: anything
 * malformed maps to [], a malformed item is dropped, and an unknown category
 * maps to null so the alcohol rule treats it as alcoholic.
 */
export function toHomeSwaps(raw: unknown): HomeSwap[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .flatMap((item: unknown): HomeSwap[] => {
      if (item === null || typeof item !== "object") {
        return [];
      }
      const row = item as Record<string, unknown>;
      const ratio = Number(row.ratio);
      if (
        typeof row.substitute_ingredient_id !== "string" ||
        typeof row.name !== "string" ||
        !Number.isFinite(ratio) ||
        ratio <= 0
      ) {
        return [];
      }
      const category =
        typeof row.category === "string" && isIngredientCategory(row.category)
          ? row.category
          : null;
      return [
        {
          substituteIngredientId: row.substitute_ingredient_id,
          name: row.name,
          ratio,
          note: typeof row.note === "string" ? row.note : null,
          category,
          allergens: toAllergenList(row.allergens),
        },
      ];
    })
    .slice(0, HOME_SWAP_ROW_LIMIT);
}

/** At most this many non alcoholic swaps per line (spec 0076 AC-5, AC-14). */
export const NA_SWAP_LIMIT = 3;

/**
 * Maps a line's `na_swaps`. Fails closed (spec 0076 API surface): anything
 * malformed maps to [], and a swap whose category is missing, unknown, or
 * alcoholic is dropped, so the client never offers an alcoholic swap even if
 * the RPC did.
 */
export function toNaSwaps(raw: unknown): NaSwap[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .flatMap((item: unknown): NaSwap[] => {
      if (item === null || typeof item !== "object") {
        return [];
      }
      const row = item as Record<string, unknown>;
      const category = row.category;
      const ratio = Number(row.ratio);
      if (
        typeof row.substitute_ingredient_id !== "string" ||
        typeof row.name !== "string" ||
        typeof category !== "string" ||
        !isIngredientCategory(category) ||
        isAlcoholicCategory(category) ||
        !Number.isFinite(ratio) ||
        ratio <= 0
      ) {
        return [];
      }
      return [
        {
          substituteIngredientId: row.substitute_ingredient_id,
          name: row.name,
          ratio,
          note: typeof row.note === "string" ? row.note : null,
          category,
          allergens: toAllergenList(row.allergens),
        },
      ];
    })
    .slice(0, NA_SWAP_LIMIT);
}

export interface RecipeDetail {
  id: string;
  name: string;
  /** The English recipes.name, only for slugs (spec 0048 AC-9). */
  baseName: string;
  instructions: string;
  imageUrl: string | null;
  alcoholicStatus: string;
  glass: string | null;
  /** Build method; null when unknown. Picks the batch's starting dilution (spec 0054 AC-10). */
  method: RecipeMethod | null;
  /** Straining as stored (e.g. "Double strain"); null when none. Read by guided mode (spec 0103 AC-5). */
  straining: string | null;
  ingredients: RecipeIngredientDetail[];
  /**
   * Flavor profile: the recipe's taste tags (tags.kind = 'taste'), already
   * localized and sorted by the RPC. Empty until classify-recipes has run.
   */
  flavorProfile: string[];
  isFavorited: boolean;
  /** Imported from TheCocktailDB (not custom or admin): show its credit (spec 0041 AC-14). */
  isCocktailDbRecipe: boolean;
  /** Drink style family; null hides the Drink Style section (spec 0043, AC-1). */
  drinkStyle: DrinkStyle | null;
  /** Localized by the RPC, falling back to English (AC-5). */
  drinkStyleNote: string | null;
  bartenderTip: string | null;
  presentationTip: string | null;
  /** Shown in mocktails only mode; false hides the recipe behind a notice (spec 0063 AC-6). */
  mocktailSafe: boolean;
  /** Community recipes credit their author; null for catalog and admin recipes (spec 0064 AC-16). */
  credit: RecipeCredit | null;
  /**
   * The author's creator page id while that page is shown to this reader;
   * null keeps the credit plain text (spec 0110 AC-4, AC-11).
   */
  creatorPublicId: string | null;
  /** The original a community recipe riffs on, while the reader can see it (spec 0083 AC-17). */
  basedOn: RecipeBasedOn | null;
  /**
   * The language the instructions text is written in: the requested locale
   * when it has its own instructions, else en. Glossary terms are matched
   * and explained in this language (spec 0084 AC-4).
   */
  instructionsLocale: Locale;
  /**
   * Ranked foods in the page locale, English when a food has no translation;
   * empty hides the Pairs well with section (spec 0085 AC-1, AC-2).
   */
  foodPairings: readonly RecipeFoodPairing[];
}

interface RecipeDetailIngredientRow {
  ingredient_id: string;
  name: string;
  measure: string | null;
  sort_order: number;
  amount_value: number | null;
  amount_max_value?: number | null;
  amount_unit: string | null;
  category: IngredientCategory | null;
  is_staple?: boolean;
  allergens?: unknown;
  swaps_reviewed?: unknown;
  na_swaps?: unknown;
  swaps?: unknown;
  abv?: unknown;
  volume_role?: unknown;
  no_measure_reviewed?: unknown;
}

export async function fetchRecipeDetail(
  client: SupabaseClient<Database>,
  id: string,
  locale: Locale = DEFAULT_LOCALE,
): Promise<RecipeDetail | null> {
  const { data, error } = await client
    .rpc("fetch_recipe_detail", { p_id: id, p_locale: locale })
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    return null;
  }

  const ingredients = ((data.ingredients as RecipeDetailIngredientRow[] | null) ?? [])
    .map((ri) => ({
      ingredientId: ri.ingredient_id,
      name: ri.name,
      measure: ri.measure,
      sortOrder: ri.sort_order,
      amountValue: ri.amount_value,
      amountMaxValue: validAmountMax(ri.amount_value, ri.amount_max_value),
      amountUnit: toRecognizedUnit(ri.amount_unit),
      category: ri.category,
      isStaple: ri.is_staple ?? false,
      allergens: toAllergenList(ri.allergens),
      // Spec 0076: a missing field reads as false and [], so no switch shows.
      swapsReviewed: ri.swaps_reviewed === true,
      naSwaps: toNaSwaps(ri.na_swaps),
      // Spec 0111 AC-13: an older payload without the field reads as [].
      swaps: toHomeSwaps(ri.swaps),
      abv: toAbv(ri.abv),
      volumeRole: toVolumeRole(ri.volume_role),
      // Spec 0096 AC-4: a missing field reads as unmarked.
      noMeasureReviewed: ri.no_measure_reviewed === true,
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return {
    id: data.id,
    name: data.name,
    baseName: data.base_name,
    instructions: data.instructions,
    imageUrl: data.image_url,
    alcoholicStatus: data.alcoholic_status,
    glass: data.glass,
    method: toRecipeMethod(data.method),
    straining: data.straining ?? null,
    ingredients,
    flavorProfile: data.taste_tags ?? [],
    isFavorited: data.is_favorited,
    isCocktailDbRecipe: data.is_cocktaildb_recipe,
    drinkStyle: isDrinkStyle(data.drink_style) ? data.drink_style : null,
    drinkStyleNote: data.drink_style_note ?? null,
    bartenderTip: data.bartender_tip ?? null,
    presentationTip: data.presentation_tip ?? null,
    // Fails closed: a missing column reads as not safe.
    mocktailSafe: data.mocktail_safe === true,
    credit: toRecipeCredit(data.is_community, data.submitted_by_name),
    creatorPublicId: isCreatorPublicId(data.creator_public_id) ? data.creator_public_id : null,
    basedOn: toRecipeBasedOn(data.based_on),
    // An unknown or missing value reads as en, the fallback text language.
    instructionsLocale: isSupportedLocale(data.instructions_locale)
      ? data.instructions_locale
      : DEFAULT_LOCALE,
    foodPairings: parseRecipeFoodPairings(data.food_pairings),
  };
}

export async function fetchRecipesByIds(
  client: SupabaseClient<Database>,
  ids: string[],
  locale: Locale = DEFAULT_LOCALE,
  { mocktailsOnly = false }: { mocktailsOnly?: boolean } = {},
): Promise<RecipeSearchResult[]> {
  if (ids.length === 0) {
    return [];
  }

  const { data, error } = await client.rpc("fetch_recipes_by_ids", {
    p_ids: ids,
    p_locale: locale,
    // Mocktails only mode (spec 0063); omitted when false (AC-17).
    ...(mocktailsOnly ? { p_mocktails_only: true } : {}),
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
  }));
}

export type FetchRecipeRedirectResult =
  | { data: string | null; error: null }
  | { data: null; error: { reason: "request_failed"; message: string } };

/**
 * The kept recipe's id when `recipeId` is a hidden duplicate (spec 0036,
 * AC-2), else null. One hop: callers never follow the result again.
 */
export async function fetchRecipeRedirect(
  client: SupabaseClient<Database>,
  recipeId: string,
): Promise<FetchRecipeRedirectResult> {
  const { data, error } = await client.rpc("resolve_recipe_redirect", {
    p_recipe_id: recipeId,
  });

  if (error) {
    return { data: null, error: { reason: "request_failed", message: error.message } };
  }

  return { data: data ?? null, error: null };
}
