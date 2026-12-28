import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { parseMeasure, type RecognizedUnit } from "./units";
import { canonicalGlass, canonicalIngredientName } from "./catalogNames";
import {
  DRINK_STYLES,
  isDrinkStyle,
  noteLength,
  RECIPE_NOTE_MAX_LENGTH,
  type DrinkStyle,
} from "./drinkStyle";
import { NON_DEFAULT_LOCALES, type NonDefaultLocale } from "./locale";
import { RECIPE_METHODS, isRecipeMethod, toRecipeMethod, type RecipeMethod } from "./recipes";
import { isTasteAxis, type TasteAxis } from "./tasteProfile";
import { validatePairingSelection } from "./foodPairings";
import { EXTRA_TOOLS, type ExtraTool } from "./gear";

export const ADMIN_RECIPE_NAME_MAX_LENGTH = 200;
export const ADMIN_RECIPE_INSTRUCTIONS_MAX_LENGTH = 10000;
export const ADMIN_RECIPES_PAGE_SIZE = 20;

export const ADMIN_ALCOHOLIC_STATUSES = [
  "alcoholic",
  "non_alcoholic",
  "optional",
  "unknown",
] as const;

export type AdminAlcoholicStatus = (typeof ADMIN_ALCOHOLIC_STATUSES)[number];

/**
 * The statuses the admin and submission forms offer. "optional" stays a valid
 * stored value (TheCocktailDB imports, older rows) but is no longer offered:
 * it reads as a cocktail everywhere.
 */
export const ALCOHOLIC_STATUS_CHOICES = [
  "alcoholic",
  "non_alcoholic",
  "unknown",
] as const satisfies readonly AdminAlcoholicStatus[];

export interface AdminRecipeSummary {
  id: string;
  name: string;
  glass: string | null;
  alcoholicStatus: string;
  source: string;
  createdAt: string;
  /** When an admin took this catalog recipe over; null while the import owns it (spec 0056). */
  adminLockedAt: string | null;
  /** Locked and TheCocktailDB (or customRecipes.json) changed it since (spec 0056 AC-5). */
  changedUpstream: boolean;
  /** Soft deleted; only listed by the "deleted" status filter (spec 0056 AC-7). */
  deletedAt: string | null;
  /** 0 to 100; null means unscored, so the next import's fame tail scores it (spec 0056 AC-7, AC-9). */
  fameScore: number | null;
}

/** Which recipes the admin list shows: live ones (the default) or soft deleted ones. */
export type AdminRecipeStatus = "live" | "deleted";

/**
 * Spec 0056 AC-7: a locked recipe whose latest source version differs from
 * the acknowledged one. A null source_hash means no hashed import has set a
 * baseline yet, so nothing can be flagged.
 */
export function isChangedUpstream(row: {
  admin_locked_at: string | null;
  source_hash: string | null;
  latest_source_hash: string | null;
}): boolean {
  return (
    row.admin_locked_at !== null &&
    row.source_hash !== null &&
    row.latest_source_hash !== row.source_hash
  );
}

/**
 * Spec 0056 AC-7: the edit page loads a deleted recipe only when it is a
 * locked catalog recipe, so the admin can Reset it. Live recipes always load.
 */
export function canOpenAdminRecipe(row: {
  deleted_at: string | null;
  admin_locked_at: string | null;
  source: string;
}): boolean {
  return row.deleted_at === null || (row.admin_locked_at !== null && row.source === "catalog");
}

/** How the admin list is ordered. */
export const ADMIN_RECIPE_SORTS = ["newest", "oldest", "name_asc", "name_desc"] as const;

export type AdminRecipeSort = (typeof ADMIN_RECIPE_SORTS)[number];

export function isAdminRecipeSort(value: string): value is AdminRecipeSort {
  return (ADMIN_RECIPE_SORTS as readonly string[]).includes(value);
}

/**
 * The admin list's Method filter (spec 0090 AC-7): any, not set (method and
 * source both null), no method (null method, source admin), or one method.
 */
export const ADMIN_METHOD_FILTERS = ["any", "not_set", "none", ...RECIPE_METHODS] as const;

export type AdminMethodFilter = (typeof ADMIN_METHOD_FILTERS)[number];

/** Reads the `method` URL param; a missing or unknown value is "any". Pure. */
export function parseAdminMethodFilter(raw: string | null | undefined): AdminMethodFilter {
  return (ADMIN_METHOD_FILTERS as readonly string[]).includes(raw ?? "")
    ? (raw as AdminMethodFilter)
    : "any";
}

export interface FetchAdminRecipesParams {
  query?: string;
  /** Defaults to "live"; "deleted" lists soft deleted recipes instead. */
  status?: AdminRecipeStatus;
  /** Defaults to "newest" (created_at descending). */
  sort?: AdminRecipeSort;
  /** Defaults to "any" (spec 0090 AC-7). */
  method?: AdminMethodFilter;
  /** ISO timestamp; only recipes created at or after it. */
  addedFrom?: string;
  /** ISO timestamp; only recipes created strictly before it. */
  addedBefore?: string;
  pageLimit?: number;
  /** Rows to skip, for the next page. */
  offset?: number;
}

export interface FetchAdminRecipesResult {
  recipes: AdminRecipeSummary[];
  hasMore: boolean;
}

/**
 * Admin scoped recipe list: every live recipe (catalog or admin sourced), or
 * with status "deleted" every soft deleted one (spec 0056 AC-7), filtered by
 * name and created_at range and ordered by date or name. Offset paginated,
 * since a name cursor cannot pass through PostgREST's or filter safely; id is
 * the tie breaker so the order is stable. A caller without is_admin gets an
 * empty, not an error, result: RLS's SELECT policy already allows any viewer
 * to read recipes, so this list's protection is entirely the admin page's own
 * session gate.
 */
export async function fetchAdminRecipes(
  client: SupabaseClient<Database>,
  {
    query = "",
    status = "live",
    sort = "newest",
    method = "any",
    addedFrom,
    addedBefore,
    pageLimit = ADMIN_RECIPES_PAGE_SIZE,
    offset = 0,
  }: FetchAdminRecipesParams = {},
): Promise<FetchAdminRecipesResult> {
  const sortColumn = sort === "name_asc" || sort === "name_desc" ? "name" : "created_at";
  const ascending = sort === "oldest" || sort === "name_asc";

  let dbQuery = client
    .from("recipes")
    .select(
      "id, name, glass, alcoholic_status, source, created_at, admin_locked_at, source_hash, latest_source_hash, deleted_at, fame_score",
    )
    .order(sortColumn, { ascending })
    .order("id", { ascending })
    // range is inclusive at both ends, so this fetches one extra row to learn hasMore.
    .range(offset, offset + pageLimit);

  dbQuery =
    status === "deleted" ? dbQuery.not("deleted_at", "is", null) : dbQuery.is("deleted_at", null);

  if (method === "not_set") {
    dbQuery = dbQuery.is("method", null).is("method_source", null);
  } else if (method === "none") {
    dbQuery = dbQuery.is("method", null).eq("method_source", "admin");
  } else if (method !== "any") {
    dbQuery = dbQuery.eq("method", method);
  }

  const trimmedQuery = query.trim();

  if (trimmedQuery) {
    dbQuery = dbQuery.ilike("name", `%${trimmedQuery}%`);
  }

  if (addedFrom) {
    dbQuery = dbQuery.gte("created_at", addedFrom);
  }

  if (addedBefore) {
    dbQuery = dbQuery.lt("created_at", addedBefore);
  }

  const { data, error } = await dbQuery;

  if (error) {
    throw error;
  }

  const rows = data ?? [];
  const hasMore = rows.length > pageLimit;
  const page = hasMore ? rows.slice(0, pageLimit) : rows;

  return {
    recipes: page.map((row) => ({
      id: row.id,
      name: row.name,
      glass: row.glass,
      alcoholicStatus: row.alcoholic_status,
      source: row.source,
      createdAt: row.created_at,
      adminLockedAt: row.admin_locked_at,
      changedUpstream: isChangedUpstream(row),
      deletedAt: row.deleted_at,
      fameScore: row.fame_score,
    })),
    hasMore,
  };
}

export interface AdminRecipeIngredient {
  name: string;
  measure: string | null;
}

export interface AdminRecipeTag {
  name: string;
}

export interface AdminRecipeDetail {
  id: string;
  name: string;
  instructions: string;
  imageUrl: string | null;
  glass: string | null;
  alcoholicStatus: string;
  region: string | null;
  source: string;
  /** When an admin took this catalog recipe over; null while the import owns it (spec 0056). */
  adminLockedAt: string | null;
  /** Locked and changed at the source since it was locked or last saved (spec 0056 AC-5). */
  changedUpstream: boolean;
  /** Set only for a locked, deleted catalog recipe, which opens with Reset and no Save (AC-7). */
  deletedAt: string | null;
  /** Build method, whoever set it (classifier or admin); null when none (spec 0054 AC-11). */
  method: RecipeMethod | null;
  /**
   * Who set the method (spec 0090). Null with a null method is "not set";
   * admin with a null method is an admin's "No method" mark.
   */
  methodSource: AdminMethodSource | null;
  /**
   * Tools beyond the method's own (spec 0094 AC-4), in the order strainer,
   * muddler. Null means not classified yet; [] means the drink needs neither.
   */
  extraTools: readonly ExtraTool[] | null;
  /** 0 to 100; null means the next import scores it (spec 0056 AC-10). */
  fameScore: number | null;
  ingredients: AdminRecipeIngredient[];
  /** Catalog tags only; taste tags are in flavorProfile. */
  tags: AdminRecipeTag[];
  /** Taste tags (tags.kind = 'taste'), sorted by name. */
  flavorProfile: AdminRecipeTag[];
  /** English notes (spec 0043). */
  drinkStyle: DrinkStyle | null;
  drinkStyleNote: string | null;
  bartenderTip: string | null;
  presentationTip: string | null;
  /** Per locale notes; null when the recipe has no translation row (spec 0045). */
  translationNotes: AdminTranslationNotesByLocale;
  /** Ingredients with no allergen review yet, for the form's hint (spec 0043). */
  unreviewedAllergenCount: number;
  /** Food pairing ids in position order; empty when none (spec 0085 AC-9). */
  foodPairings: readonly string[];
}

export const ADMIN_METHOD_SOURCES = ["classifier", "admin"] as const;

export type AdminMethodSource = (typeof ADMIN_METHOD_SOURCES)[number];

/** Narrows a stored method_source: anything else reads as null. */
export function toAdminMethodSource(raw: unknown): AdminMethodSource | null {
  return typeof raw === "string" && (ADMIN_METHOD_SOURCES as readonly string[]).includes(raw)
    ? (raw as AdminMethodSource)
    : null;
}

/** The admin form's "No method" pick: stored as a null method with source admin (spec 0090). */
export const ADMIN_NO_METHOD = "none";

/** What the admin form's Method field can hold once picked (spec 0090 AC-3). */
export type AdminMethodPick = RecipeMethod | typeof ADMIN_NO_METHOD;

export function isAdminMethodPick(value: unknown): value is AdminMethodPick {
  return value === ADMIN_NO_METHOD || isRecipeMethod(value);
}

/**
 * The pick a recipe opens with (spec 0090 AC-3): its method, "none" when an
 * admin marked it as having no method, or null (the placeholder) when it is
 * not set yet. Pure.
 */
export function loadedMethodPick(recipe: {
  method: RecipeMethod | null;
  methodSource: AdminMethodSource | null;
}): AdminMethodPick | null {
  if (recipe.method !== null) return recipe.method;
  return recipe.methodSource === "admin" ? ADMIN_NO_METHOD : null;
}

/**
 * Whether a save sends p_set_method = true (spec 0090 AC-3): always, unless
 * the pick equals a loaded method or "No method" mark, so an unrelated edit
 * never turns a classifier pick into an admin pick. Pure.
 */
export function shouldSetMethod(
  pick: AdminMethodPick | null,
  loaded: AdminMethodPick | null,
): boolean {
  return loaded === null || pick !== loaded;
}

const isExtraTool = (value: unknown): value is ExtraTool =>
  (EXTRA_TOOLS as readonly unknown[]).includes(value);

/**
 * A set of extra tools in the fixed order strainer, muddler, deduplicated
 * (spec 0094 AC-4). Unknown entries are dropped. Pure.
 */
export function orderExtraTools(tools: readonly unknown[]): ExtraTool[] {
  return EXTRA_TOOLS.filter((tool) => tools.includes(tool));
}

/** Narrows a stored extra_tools: null stays null (not classified). Pure. */
export function toExtraTools(raw: readonly string[] | null): ExtraTool[] | null {
  return raw === null ? null : orderExtraTools(raw);
}

/**
 * Whether a save sends p_set_extra_tools = true (spec 0094 AC-4): always on
 * create or when the loaded value is null; on edit, only when the boxes
 * differ from what was loaded, so an unrelated edit never turns a classifier
 * pick into an admin pick. Pure.
 */
export function shouldSetExtraTools(
  picked: readonly ExtraTool[],
  loaded: readonly ExtraTool[] | null,
): boolean {
  if (loaded === null) return true;
  const a = orderExtraTools(picked);
  const b = orderExtraTools(loaded);
  return a.length !== b.length || a.some((tool, index) => tool !== b[index]);
}

export interface AdminTranslationNotes {
  drink_style_note: string | null;
  bartender_tip: string | null;
  presentation_tip: string | null;
}

export type AdminTranslationNotesByLocale = Record<NonDefaultLocale, AdminTranslationNotes | null>;

/** One entry per supported non English locale, null where no row exists. */
export function toTranslationNotesByLocale(
  rows: readonly (AdminTranslationNotes & { locale: string })[],
): AdminTranslationNotesByLocale {
  return Object.fromEntries(
    NON_DEFAULT_LOCALES.map((locale) => {
      const row = rows.find((candidate) => candidate.locale === locale);
      return [
        locale,
        row
          ? {
              drink_style_note: row.drink_style_note,
              bartender_tip: row.bartender_tip,
              presentation_tip: row.presentation_tip,
            }
          : null,
      ];
    }),
  ) as AdminTranslationNotesByLocale;
}

/**
 * A direct, non locale aware read of a recipe's own canonical fields plus
 * its ingredients and tags, for pre filling the admin edit form. Deliberately
 * not fetch_recipe_detail (spec 0020's RPC): that function resolves locale
 * translations and omits tags, neither of which the admin form edits.
 */
export async function fetchAdminRecipeDetail(
  client: SupabaseClient<Database>,
  id: string,
): Promise<AdminRecipeDetail | null> {
  const { data, error } = await client
    .from("recipes")
    .select(
      `id, name, instructions, image_url, glass, alcoholic_status, region, source, method, method_source, extra_tools, fame_score, admin_locked_at,
       source_hash, latest_source_hash, deleted_at,
       drink_style, drink_style_note, bartender_tip, presentation_tip,
       recipe_ingredients ( measure, sort_order, ingredients ( name, allergens ) ),
       recipe_tags ( tags ( name, kind ) ),
       recipe_translations ( locale, drink_style_note, bartender_tip, presentation_tip ),
       recipe_food_pairings ( food_id, position )`,
    )
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data || !canOpenAdminRecipe(data)) {
    return null;
  }

  const ingredients = [...data.recipe_ingredients]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((ri) => ({ name: ri.ingredients.name, measure: ri.measure }));

  const tags = data.recipe_tags
    .filter((rt) => rt.tags.kind === "catalog")
    .map((rt) => ({ name: rt.tags.name }));

  const flavorProfile = data.recipe_tags
    .filter((rt) => rt.tags.kind === "taste")
    .map((rt) => ({ name: rt.tags.name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    id: data.id,
    name: data.name,
    instructions: data.instructions,
    imageUrl: data.image_url,
    glass: data.glass,
    alcoholicStatus: data.alcoholic_status,
    region: data.region,
    source: data.source,
    adminLockedAt: data.admin_locked_at,
    changedUpstream: isChangedUpstream(data),
    deletedAt: data.deleted_at,
    method: toRecipeMethod(data.method),
    methodSource: toAdminMethodSource(data.method_source),
    extraTools: toExtraTools(data.extra_tools),
    fameScore: data.fame_score,
    ingredients,
    tags,
    flavorProfile,
    drinkStyle: isDrinkStyle(data.drink_style) ? data.drink_style : null,
    drinkStyleNote: data.drink_style_note,
    bartenderTip: data.bartender_tip,
    presentationTip: data.presentation_tip,
    translationNotes: toTranslationNotesByLocale(data.recipe_translations),
    unreviewedAllergenCount: data.recipe_ingredients.filter(
      (ri) => ri.ingredients.allergens === null,
    ).length,
    foodPairings: [...data.recipe_food_pairings]
      .sort((a, b) => a.position - b.position)
      .map((pairing) => pairing.food_id),
  };
}

export type AdminRecipeFormIngredient = { name: string; measure: string | null };
export type AdminRecipeFormTag = { name: string };
/**
 * A flavor profile row (spec 0081 AC-20): the name, and the taste it counts
 * as. The axis is only stored when the save creates the tag (or promotes a
 * catalog tag); rows loaded from an existing recipe start with `axis: null`.
 */
export type AdminRecipeFormFlavor = { name: string; axis: TasteAxis | null };
/** One element of `p_flavor_profile`. */
export type FlavorProfilePayloadEntry = { name: string; axis: TasteAxis | null };

export interface AdminRecipeFormValues {
  recipeId: string | null;
  name: string;
  instructions: string;
  glass: string | null;
  alcoholicStatus: AdminAlcoholicStatus;
  region: string | null;
  ingredients: AdminRecipeFormIngredient[];
  tags: AdminRecipeFormTag[];
  /**
   * Null leaves the recipe's flavor profile as it is (a new recipe then gets
   * classify-recipes' tags). An array replaces it and locks it against
   * reclassification, so send one only when the admin touched the picker.
   */
  flavorProfile: AdminRecipeFormFlavor[] | null;
  /**
   * The Method pick (spec 0090 AC-3): a method, or "none" for "No method".
   * Null is the unpicked placeholder, which the validator rejects. Stored as
   * an admin pick the classifier never overwrites.
   */
  method: AdminMethodPick | null;
  /**
   * Sent as p_set_method. False only when editing and the pick equals the
   * loaded method or mark (`shouldSetMethod`), so the stored source stays.
   * Submission approval always sets the method, whatever this says.
   */
  setMethod: boolean;
  /**
   * The "Needs a strainer" and "Needs a muddler" boxes (spec 0094 AC-4), as
   * the ticked tools. Stored in the fixed order as an admin pick.
   */
  extraTools: readonly ExtraTool[];
  /**
   * Sent as p_set_extra_tools (`shouldSetExtraTools`): false only when
   * editing, the loaded value is not null, and both boxes are unchanged.
   * Submission approval always sets the extra tools.
   */
  setExtraTools: boolean;
  /**
   * The fame score field's raw text (spec 0056 AC-10). Always sent with
   * p_set_fame_score = true: a whole number 0 to 100 is saved, blank saves
   * null (the next import scores it), anything else is a form error.
   */
  fameScore: string;
  /** Spec 0043: null means none. */
  drinkStyle: DrinkStyle | null;
  /** Empty means none. */
  drinkStyleNote: string;
  bartenderTip: string;
  presentationTip: string;
  /**
   * The picker's three ordered slots, null for an empty one (spec 0085 AC-9).
   * Compacted before validation and sending; filled slots keep their order.
   */
  foodPairings: readonly (string | null)[];
  /** The compacted ids as loaded, `[]` on create; pairings are sent only when they differ. */
  loadedFoodPairings: readonly string[];
}

export type AdminRecipeValidationError =
  | { field: "name"; reason: "required" | "too_long" }
  | { field: "instructions"; reason: "required" | "too_long" }
  | { field: "alcoholicStatus"; reason: "invalid" }
  | { field: "method"; reason: "required" | "invalid" }
  | { field: "extraTools"; reason: "invalid" }
  | { field: "fameScore"; reason: "invalid" }
  | { field: "ingredients"; reason: "required" }
  | { field: "drinkStyle"; reason: "invalid" }
  | { field: "drinkStyleNote"; reason: "too_long" | "needs_style" }
  | { field: "bartenderTip"; reason: "too_long" }
  | { field: "presentationTip"; reason: "too_long" }
  | { field: "foodPairings"; reason: "count" };

const isNoteTooLong = (text: string) => noteLength(text.trim()) > RECIPE_NOTE_MAX_LENGTH;

export const FAME_SCORE_MIN = 0;
export const FAME_SCORE_MAX = 100;

export type ParseFameScoreResult =
  { data: number | null; error: null } | { data: null; error: "invalid" };

/**
 * The admin fame score field (spec 0056 AC-10): blank is null (the next
 * import scores it), a whole number from 0 to 100 is that number, anything
 * else (a fraction, a sign, a letter, out of range) is invalid. Pure.
 */
export function parseFameScore(text: string): ParseFameScoreResult {
  const trimmed = text.trim();
  if (trimmed === "") {
    return { data: null, error: null };
  }
  if (!/^\d{1,3}$/.test(trimmed)) {
    return { data: null, error: "invalid" };
  }
  const value = Number(trimmed);
  return value >= FAME_SCORE_MIN && value <= FAME_SCORE_MAX
    ? { data: value, error: null }
    : { data: null, error: "invalid" };
}

/**
 * Mirrors admin_upsert_recipe's and admin_set_recipe_notes' own checks
 * (spec 0030 AC-8, spec 0043 AC-10) so an invalid submission is caught
 * before the round trip, not only inside the functions.
 */
export function validateAdminRecipeForm(
  values: AdminRecipeFormValues,
): AdminRecipeValidationError[] {
  const errors: AdminRecipeValidationError[] = [];
  const trimmedName = values.name.trim();
  const trimmedInstructions = values.instructions.trim();

  if (trimmedName.length === 0) {
    errors.push({ field: "name", reason: "required" });
  } else if (trimmedName.length > ADMIN_RECIPE_NAME_MAX_LENGTH) {
    errors.push({ field: "name", reason: "too_long" });
  }

  if (trimmedInstructions.length === 0) {
    errors.push({ field: "instructions", reason: "required" });
  } else if (trimmedInstructions.length > ADMIN_RECIPE_INSTRUCTIONS_MAX_LENGTH) {
    errors.push({ field: "instructions", reason: "too_long" });
  }

  if (!ADMIN_ALCOHOLIC_STATUSES.includes(values.alcoholicStatus)) {
    errors.push({ field: "alcoholicStatus", reason: "invalid" });
  }

  // Spec 0090 AC-3: a pick is required, so a save never leaves a gap.
  if (values.method === null) {
    errors.push({ field: "method", reason: "required" });
  } else if (!isAdminMethodPick(values.method)) {
    errors.push({ field: "method", reason: "invalid" });
  }

  // Spec 0094 AC-4: mirrors the core's 'extra tools must be strainer or muddler'.
  if (!values.extraTools.every(isExtraTool)) {
    errors.push({ field: "extraTools", reason: "invalid" });
  }

  if (parseFameScore(values.fameScore).error !== null) {
    errors.push({ field: "fameScore", reason: "invalid" });
  }

  const nonEmptyIngredients = values.ingredients.filter((i) => i.name.trim().length > 0);

  if (nonEmptyIngredients.length === 0) {
    errors.push({ field: "ingredients", reason: "required" });
  }

  if (values.drinkStyle !== null && !DRINK_STYLES.includes(values.drinkStyle)) {
    errors.push({ field: "drinkStyle", reason: "invalid" });
  }

  if (isNoteTooLong(values.drinkStyleNote)) {
    errors.push({ field: "drinkStyleNote", reason: "too_long" });
  } else if (values.drinkStyleNote.trim() && values.drinkStyle === null) {
    errors.push({ field: "drinkStyleNote", reason: "needs_style" });
  }

  if (isNoteTooLong(values.bartenderTip)) {
    errors.push({ field: "bartenderTip", reason: "too_long" });
  }

  if (isNoteTooLong(values.presentationTip)) {
    errors.push({ field: "presentationTip", reason: "too_long" });
  }

  // The form disables a food picked in another slot, so only the count can be
  // wrong here; a duplicate is still refused by the RPC.
  const pairingCheck = validatePairingSelection(compactPairingSlots(values.foodPairings));
  if (!pairingCheck.ok && pairingCheck.reason === "count") {
    errors.push({ field: "foodPairings", reason: "count" });
  }

  return errors;
}

/** The picker's slots without the empty ones, filled slots in order (spec 0085 AC-9). */
export const compactPairingSlots = (slots: readonly (string | null)[]): readonly string[] =>
  slots.filter((slot): slot is string => slot !== null && slot !== "");

/** Whether two ordered id lists differ; order is the rank, so it counts. */
export const pairingsChanged = (a: readonly string[], b: readonly string[]): boolean =>
  a.length !== b.length || a.some((id, index) => id !== b[index]);

export type SaveAdminRecipeError =
  | { reason: "validation"; errors: AdminRecipeValidationError[] }
  | { reason: "request_failed"; message: string }
  /** The recipe saved under `id` but its notes did not; retry with that id (spec 0043). */
  | { reason: "notes_failed"; id: string; message: string }
  /** The recipe and notes saved under `id` but its food pairings did not (spec 0085 AC-9). */
  | { reason: "pairings_failed"; id: string; message: string };

export type SaveAdminRecipeResult =
  { data: { id: string }; error: null } | { data: null; error: SaveAdminRecipeError };

// A type alias, not an interface, so it stays assignable to the RPC's Json arg.
export type AdminIngredientPayload = {
  name: string;
  measure: string | null;
  sortOrder: number;
  amount_value: number | null;
  /** The high end of a range (spec 0054 AC-3); null for a single amount. */
  amount_max_value: number | null;
  amount_unit: RecognizedUnit | null;
};

/**
 * Builds the admin_upsert_recipe ingredient payload, parsing each trimmed
 * measure with the shared parser so an admin save keeps the recipe's unit
 * toggle and batch panel working (spec 0035 AC-8). An unparsed line sends
 * both amount fields as null. Names get the catalog casing rule, so an admin
 * save never flips a shared ingredient's name back (spec 0036 AC-7).
 */
export function toAdminIngredientPayload(
  ingredients: readonly AdminRecipeFormIngredient[],
): AdminIngredientPayload[] {
  return ingredients.map((ingredient, index) => {
    const measure = ingredient.measure?.trim() || null;
    const parsed = parseMeasure(measure);
    return {
      name: canonicalIngredientName(ingredient.name),
      measure,
      sortOrder: index,
      amount_value: parsed?.value ?? null,
      amount_max_value: parsed?.maxValue ?? null,
      amount_unit: parsed?.unit ?? null,
    };
  });
}

/**
 * Splits pasted text into tag or flavor names for the admin form's paste to
 * fill: one name per line or comma separated item, trimmed, with a leading
 * list bullet dropped, blanks skipped, and case insensitive repeats removed.
 */
export function splitNameList(text: string): string[] {
  const names = text
    .split(/[\r\n,]+/)
    .map((item) => item.trim().replace(/^[-*•·–]\s*/, ""))
    .filter((item) => item.length > 0);

  return names.filter(
    (name, index) =>
      names.findIndex((other) => other.toLowerCase() === name.toLowerCase()) === index,
  );
}

/**
 * A tag name as `tags.normalized_name` stores it: whitespace runs collapsed
 * to one space, trimmed, lowercased. Two names with the same key are one tag.
 */
export function normalizeTagName(name: string): string {
  return name.replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * The `p_flavor_profile` payload both admin save paths send (spec 0081
 * AC-20): blank names dropped, names trimmed, and repeats (compared by
 * `normalizeTagName`, like `tags.normalized_name`) removed, keeping the first
 * entry and its axis, so one save never sends two axes for one tag. Null
 * passes through: it leaves the recipe's flavor profile unchanged.
 */
export function toFlavorProfilePayload(
  flavors: readonly AdminRecipeFormFlavor[] | null,
): FlavorProfilePayloadEntry[] | null {
  if (flavors === null) return null;

  const entries = flavors
    .map((flavor) => ({ name: flavor.name.trim(), axis: flavor.axis }))
    .filter((flavor) => flavor.name.length > 0);

  return entries.filter(
    (entry, index) =>
      entries.findIndex(
        (other) => normalizeTagName(other.name) === normalizeTagName(entry.name),
      ) === index,
  );
}

/**
 * Thin wrapper over the admin_upsert_recipe RPC (spec 0030): resolves or
 * creates each ingredient/tag/flavor by normalized name and replaces the recipe's
 * join rows in one transaction, so a save either fully succeeds or fully
 * fails (AC-8). Then admin_set_recipe_notes saves the English style and tips
 * (spec 0043 AC-10); if only that call fails, the result is `notes_failed`
 * with the saved id, so a retry updates that recipe instead of creating one.
 * Last, only when the compacted picker differs from what loaded,
 * admin_set_recipe_pairings replaces the food pairings (spec 0085 AC-9); its
 * failure is `pairings_failed`, with the same retry rule.
 */
export async function saveAdminRecipe(
  client: SupabaseClient<Database>,
  values: AdminRecipeFormValues,
): Promise<SaveAdminRecipeResult> {
  const errors = validateAdminRecipeForm(values);

  if (errors.length > 0) {
    return { data: null, error: { reason: "validation", errors } };
  }

  const nonEmptyIngredients = values.ingredients.filter((i) => i.name.trim().length > 0);
  const nonEmptyTags = values.tags.filter((t) => t.name.trim().length > 0);

  // The generated RPC Args type marks these text params non-nullable (a
  // Supabase type generator limitation for plpgsql functions), but the
  // underlying Postgres function accepts null for all of them.
  const { data, error } = await client.rpc("admin_upsert_recipe", {
    p_recipe_id: values.recipeId,
    p_name: values.name.trim(),
    p_instructions: values.instructions.trim(),
    p_glass: canonicalGlass(values.glass),
    p_alcoholic_status: values.alcoholicStatus,
    p_region: values.region?.trim() || null,
    p_ingredients: toAdminIngredientPayload(nonEmptyIngredients),
    p_tags: nonEmptyTags.map((tag) => ({ name: tag.name.trim() })),
    p_flavor_profile: toFlavorProfilePayload(values.flavorProfile),
    p_set_method: values.setMethod,
    p_method: values.method,
    p_set_extra_tools: values.setExtraTools,
    p_extra_tools: orderExtraTools(values.extraTools),
    // Validated above, so data is the score or null.
    p_set_fame_score: true,
    p_fame_score: parseFameScore(values.fameScore).data,
  } as Database["public"]["Functions"]["admin_upsert_recipe"]["Args"]);

  if (error) {
    return { data: null, error: { reason: "request_failed", message: error.message } };
  }

  const id = data as unknown as string;

  // Same generator limitation: these text params accept null (none).
  const notes = await client.rpc("admin_set_recipe_notes", {
    p_recipe_id: id,
    p_drink_style: values.drinkStyle,
    p_drink_style_note: values.drinkStyleNote.trim() || null,
    p_bartender_tip: values.bartenderTip.trim() || null,
    p_presentation_tip: values.presentationTip.trim() || null,
  } as Database["public"]["Functions"]["admin_set_recipe_notes"]["Args"]);

  if (notes.error) {
    return { data: null, error: { reason: "notes_failed", id, message: notes.error.message } };
  }

  const foodIds = compactPairingSlots(values.foodPairings);
  if (pairingsChanged(foodIds, values.loadedFoodPairings)) {
    const pairings = await client.rpc("admin_set_recipe_pairings", {
      p_recipe_id: id,
      p_food_ids: [...foodIds],
    });
    if (pairings.error) {
      return {
        data: null,
        error: { reason: "pairings_failed", id, message: pairings.error.message },
      };
    }
  }

  return { data: { id }, error: null };
}

export type SetRecipeTranslationNotesResult =
  | { data: true; error: null }
  | {
      data: null;
      error:
        | { reason: "too_long" }
        | { reason: "no_translation_row" }
        | { reason: "request_failed"; message: string };
    };

/**
 * Saves one locale's notes (spec 0045 AC-11). Blank stores null, so the page
 * falls back to English. A recipe with no row for that locale is an explicit
 * error, not a silent no op.
 */
export async function setRecipeTranslationNotes(
  client: SupabaseClient<Database>,
  recipeId: string,
  locale: NonDefaultLocale,
  notes: AdminTranslationNotes,
): Promise<SetRecipeTranslationNotesResult> {
  const texts = [notes.drink_style_note, notes.bartender_tip, notes.presentation_tip];

  if (texts.some((text) => isNoteTooLong(text ?? ""))) {
    return { data: null, error: { reason: "too_long" } };
  }

  // Same generator limitation as admin_set_recipe_notes: these accept null.
  const { error } = await client.rpc("admin_set_recipe_translation_notes", {
    p_recipe_id: recipeId,
    p_locale: locale,
    p_drink_style_note: notes.drink_style_note?.trim() || null,
    p_bartender_tip: notes.bartender_tip?.trim() || null,
    p_presentation_tip: notes.presentation_tip?.trim() || null,
  } as Database["public"]["Functions"]["admin_set_recipe_translation_notes"]["Args"]);

  if (error) {
    return error.code === "P0002"
      ? { data: null, error: { reason: "no_translation_row" } }
      : { data: null, error: { reason: "request_failed", message: error.message } };
  }

  return { data: true, error: null };
}

export type DeleteAdminRecipeResult =
  | { data: true; error: null }
  | {
      data: null;
      error: { reason: "merge_target" } | { reason: "request_failed"; message: string };
    };

/** admin_delete_recipe's refusal for a recipe a merged duplicate points to (spec 0056 AC-3). */
const MERGE_TARGET_MESSAGE = "this recipe is a merge target in catalogOverrides.json";

/**
 * Soft deletes a recipe; a catalog recipe is also locked so no import brings
 * it back (spec 0056 AC-3). A merge target is refused as `merge_target`.
 */
export async function deleteAdminRecipe(
  client: SupabaseClient<Database>,
  recipeId: string,
): Promise<DeleteAdminRecipeResult> {
  const { error } = await client.rpc("admin_delete_recipe", { p_recipe_id: recipeId });

  if (error) {
    return error.message.includes(MERGE_TARGET_MESSAGE)
      ? { data: null, error: { reason: "merge_target" } }
      : { data: null, error: { reason: "request_failed", message: error.message } };
  }

  return { data: true, error: null };
}

export type ResetAdminRecipeResult =
  | { data: true; error: null }
  | { data: null; error: { reason: "request_failed"; message: string } };

/**
 * Hands a locked catalog recipe back to the import (spec 0056 AC-6): clears
 * its lock, so the next import rewrites its import owned content from source
 * and brings it back if it was deleted and is still in source.
 */
export async function resetAdminRecipeToSource(
  client: SupabaseClient<Database>,
  recipeId: string,
): Promise<ResetAdminRecipeResult> {
  const { error } = await client.rpc("admin_reset_recipe_to_source", { p_recipe_id: recipeId });

  return error
    ? { data: null, error: { reason: "request_failed", message: error.message } }
    : { data: true, error: null };
}

/**
 * Distinct, sorted glass names already used by non deleted recipes, for the
 * admin form's glass autocomplete. recipes.glass is free text (no lookup
 * table), so reusing an existing spelling is the only guard against near
 * duplicates like "Highball" vs "Highball glass".
 */
export async function fetchAdminGlassNames(client: SupabaseClient<Database>): Promise<string[]> {
  const { data, error } = await client
    .from("recipes")
    .select("glass")
    .is("deleted_at", null)
    .not("glass", "is", null);

  if (error) {
    throw error;
  }

  const names = (data ?? [])
    .map((row) => row.glass?.trim() ?? "")
    .filter((glass) => glass.length > 0);

  return [...new Set(names)].sort((a, b) => a.localeCompare(b));
}

/**
 * Every existing catalog tag name, sorted, for the admin form's tag
 * autocomplete. admin_upsert_recipe resolves tags by normalized name, so
 * reusing an existing spelling links the existing tag instead of creating a
 * near duplicate. Taste tags are left out: the Flavor profile picker owns them.
 */
export async function fetchAdminTagNames(client: SupabaseClient<Database>): Promise<string[]> {
  const { data, error } = await client
    .from("tags")
    .select("name")
    .eq("kind", "catalog")
    .order("name");

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => row.name);
}

/** An existing flavor (taste tag) and the taste it counts as, if any. */
export interface AdminFlavorName {
  name: string;
  tasteAxis: TasteAxis | null;
}

/**
 * Every existing flavor profile name (taste tags) with its taste axis,
 * sorted, for the admin form's flavor autocomplete and the Counts as picker
 * (spec 0081 AC-20). A name that isn't listed is created as a new taste tag
 * on save.
 */
export async function fetchAdminFlavorNames(
  client: SupabaseClient<Database>,
): Promise<AdminFlavorName[]> {
  const { data, error } = await client
    .from("tags")
    .select("name, taste_axis")
    .eq("kind", "taste")
    .order("name");

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => ({
    name: row.name,
    tasteAxis: isTasteAxis(row.taste_axis) ? row.taste_axis : null,
  }));
}
