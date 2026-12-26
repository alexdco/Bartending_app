import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { ALLERGENS, toAllergenList, type Allergen } from "./allergens";
import { ALCOHOLIC_INGREDIENT_CATEGORIES, isAlcoholicCategory } from "./ingredientCategory";
import { isPriceTier, type PriceTier } from "./priceTier";
import { toAbv, toVolumeRole, type VolumeRole } from "./recipes";
import { isSyrupKind, type SyrupKind } from "./homemadeSyrup";

// Admin ingredient allergen editor (spec 0043 AC-11).

export const ADMIN_INGREDIENTS_PAGE_SIZE = 50;

export interface AdminIngredient {
  id: string;
  name: string;
  /** Null = not reviewed yet, empty = reviewed, none. */
  allergens: readonly Allergen[] | null;
  /** Spec 0078 AC-11: decides which Strength input the row shows. */
  category: string | null;
  /** Read only for alcoholic categories; null = not set. */
  abv: number | null;
  /** Read only for the other categories; null = not set. */
  volumeRole: VolumeRole | null;
  /** Spec 0082 AC-12: the homemade syrup kind; null = not trackable. */
  syrupKind: SyrupKind | null;
  /** Spec 0106 AC-13: staples never get a price tier select. */
  isStaple: boolean;
  /** Spec 0106 AC-1: null = not set. */
  priceTier: PriceTier | null;
}

export interface FetchAdminIngredientsParams {
  query?: string;
  notReviewedOnly?: boolean;
  /** Spec 0106 AC-13: only non staple alcoholic rows with no price tier (a null category counts). */
  priceTierUnsetOnly?: boolean;
  /** Zero based. */
  page?: number;
  pageSize?: number;
}

export interface FetchAdminIngredientsResult {
  ingredients: AdminIngredient[];
  total: number;
}

/** Escapes the ILIKE wildcards (% and _) and the escape character itself. */
export function escapeLikePattern(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * One page of ingredients by English name, with an optional "not reviewed"
 * filter. A plain table read: the ingredients_select policy lets anyone read
 * ingredients, so the page's own admin gate is the protection here.
 */
export async function fetchAdminIngredients(
  client: SupabaseClient<Database>,
  {
    query = "",
    notReviewedOnly = false,
    priceTierUnsetOnly = false,
    page = 0,
    pageSize = ADMIN_INGREDIENTS_PAGE_SIZE,
  }: FetchAdminIngredientsParams = {},
): Promise<FetchAdminIngredientsResult> {
  let dbQuery = client
    .from("ingredients")
    .select("id, name, allergens, category, abv, volume_role, syrup_kind, is_staple, price_tier", {
      count: "exact",
    })
    .order("name")
    .order("id")
    .range(page * pageSize, page * pageSize + pageSize - 1);

  const trimmedQuery = query.trim();

  if (trimmedQuery) {
    dbQuery = dbQuery.ilike("name", `%${escapeLikePattern(trimmedQuery)}%`);
  }

  if (notReviewedOnly) {
    dbQuery = dbQuery.is("allergens", null);
  }

  if (priceTierUnsetOnly) {
    dbQuery = dbQuery
      .eq("is_staple", false)
      .is("price_tier", null)
      .or(`category.is.null,category.in.(${[...ALCOHOLIC_INGREDIENT_CATEGORIES].join(",")})`);
  }

  const { data, error, count } = await dbQuery;

  if (error) {
    throw error;
  }

  return {
    ingredients: (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      allergens: toAllergenList(row.allergens),
      category: row.category,
      abv: toAbv(row.abv),
      volumeRole: toVolumeRole(row.volume_role),
      syrupKind: isSyrupKind(row.syrup_kind) ? row.syrup_kind : null,
      isStaple: row.is_staple,
      priceTier: isPriceTier(row.price_tier) ? row.price_tier : null,
    })),
    total: count ?? 0,
  };
}

/** One row's checkboxes: "none" and the allergen boxes are mutually exclusive. */
export interface AllergenSelection {
  readonly none: boolean;
  readonly allergens: readonly Allergen[];
}

export function selectionFromAllergens(allergens: readonly Allergen[] | null): AllergenSelection {
  return { none: allergens !== null && allergens.length === 0, allergens: allergens ?? [] };
}

/** Checking an allergen turns "none" off; the list stays in ALLERGENS order. */
export function toggleAllergen(
  selection: AllergenSelection,
  allergen: Allergen,
): AllergenSelection {
  const checked = selection.allergens.includes(allergen);
  return {
    none: false,
    allergens: ALLERGENS.filter((a) =>
      a === allergen ? !checked : selection.allergens.includes(a),
    ),
  };
}

/** Checking "none" clears every allergen box. */
export function toggleNone(selection: AllergenSelection): AllergenSelection {
  return selection.none
    ? { none: false, allergens: selection.allergens }
    : { none: true, allergens: [] };
}

/** Only a reviewed state can be saved, so the app never writes null. */
export function canSaveSelection(selection: AllergenSelection): boolean {
  return selection.none || selection.allergens.length > 0;
}

export type SetIngredientAllergensResult =
  | { data: true; error: null }
  | { data: null; error: { reason: "request_failed"; message: string } };

/** Thin wrapper over admin_set_ingredient_allergens (is_admin checked in the RPC). */
export async function setIngredientAllergens(
  client: SupabaseClient<Database>,
  ingredientId: string,
  selection: AllergenSelection,
): Promise<SetIngredientAllergensResult> {
  const { error } = await client.rpc("admin_set_ingredient_allergens", {
    p_ingredient_id: ingredientId,
    p_allergens: selection.none ? [] : [...selection.allergens],
  });

  if (error) {
    return { data: null, error: { reason: "request_failed", message: error.message } };
  }

  return { data: true, error: null };
}

// Admin Strength field (spec 0078 AC-11): ABV for alcoholic categories, a
// volume role for the others, disabled until the ingredient has a category.

export type StrengthFieldKind = "abv" | "volumeRole" | "unclassified";

/** Which Strength input a row shows, from its live category. */
export function strengthFieldKind(category: string | null): StrengthFieldKind {
  if (category === null) return "unclassified";
  return isAlcoholicCategory(category) ? "abv" : "volumeRole";
}

export type ParsedAbvInput =
  { readonly ok: true; readonly abv: number | null } | { readonly ok: false };

/**
 * The ABV text box: empty clears the value (null); otherwise a number from 0
 * to 100 with at most one decimal. A comma decimal separator is accepted.
 */
export function parseAbvInput(text: string): ParsedAbvInput {
  const trimmed = text.trim().replace(",", ".");
  if (trimmed === "") return { ok: true, abv: null };
  if (!/^\d{1,3}(\.\d)?$/.test(trimmed)) return { ok: false };
  const abv = Number(trimmed);
  return abv >= 0 && abv <= 100 ? { ok: true, abv } : { ok: false };
}

export type IngredientStrengthValue =
  { readonly abv: number | null } | { readonly volumeRole: VolumeRole };

export type SetIngredientStrengthResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "forbidden" | "invalid" | "not_found" | "network" };

/** Maps the RPC's error codes (42501, 22023, P0002); anything else reads as network. */
export function strengthErrorReason(
  code: string | undefined,
): Exclude<SetIngredientStrengthResult, { ok: true }>["reason"] {
  switch (code) {
    case "42501":
      return "forbidden";
    case "22023":
      return "invalid";
    case "P0002":
      return "not_found";
    default:
      return "network";
  }
}

/** Thin wrapper over admin_set_ingredient_strength (is_admin checked in the RPC). */
export async function setIngredientStrength(
  client: SupabaseClient<Database>,
  ingredientId: string,
  value: IngredientStrengthValue,
): Promise<SetIngredientStrengthResult> {
  const args =
    "abv" in value
      ? { p_id: ingredientId, ...(value.abv === null ? {} : { p_abv: value.abv }) }
      : { p_id: ingredientId, p_volume_role: value.volumeRole };
  const { error } = await client.rpc("admin_set_ingredient_strength", args);
  return error ? { ok: false, reason: strengthErrorReason(error.code) } : { ok: true };
}

// Admin price tier select (spec 0106 AC-13): non staple alcoholic rows only.

/** Whether a row shows the price tier select; a null category counts as alcoholic, as in SQL. */
export function showsPriceTierSelect(
  ingredient: Pick<AdminIngredient, "isStaple" | "category">,
): boolean {
  return !ingredient.isStaple && isAlcoholicCategory(ingredient.category);
}

export type SetIngredientPriceTierResult = SetIngredientStrengthResult;

/** Thin wrapper over admin_set_ingredient_price_tier; null clears. Never throws. */
export async function setIngredientPriceTier(
  client: SupabaseClient<Database>,
  ingredientId: string,
  tier: PriceTier | null,
): Promise<SetIngredientPriceTierResult> {
  try {
    const { error } = await client.rpc("admin_set_ingredient_price_tier", {
      p_id: ingredientId,
      ...(tier === null ? {} : { p_tier: tier }),
    });
    return error ? { ok: false, reason: strengthErrorReason(error.code) } : { ok: true };
  } catch {
    return { ok: false, reason: "network" };
  }
}
