// Swap editing admin page (spec 0087): the list and editor reads, the one
// client side validator that mirrors admin_set_ingredient_substitutes
// (AC-9), and the save and clear calls. Every function returns an explicit
// result and never throws.
// Spec: docs/specs/0087-swap-editing-admin-page/index.md
import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "./adminLearnArticles";
import { toAllergenList, type Allergen } from "./allergens";
import type { Database, Json } from "./database.types";
import { isAlcoholicCategory } from "./ingredientCategory";
import { cleanNote, roundRatio, SUBSTITUTE_RULES, substituteRanks } from "./substitutePlacement";

export const ADMIN_SUBSTITUTES_PAGE_SIZE = 50;

export type SubstituteReviewSource = "script" | "admin";

function toSource(value: string | null): SubstituteReviewSource | null {
  return value === "script" || value === "admin" ? value : null;
}

// List (AC-2) -----------------------------------------------------------------------

export interface AdminSubstituteListFilters {
  readonly query: string;
  readonly notReviewed: boolean;
  readonly usedLive: boolean;
  readonly translationsPending: boolean;
  readonly missingNa: boolean;
  readonly doesntFit: boolean;
  /** 0 based. */
  readonly page: number;
}

export interface AdminSubstituteListRow {
  readonly id: string;
  readonly name: string;
  readonly category: string | null;
  /** Swaps at rank 1 to 5. */
  readonly barCount: number;
  /** Swaps at rank 6 to 8. */
  readonly naCount: number;
  readonly reviewedAt: string | null;
  readonly source: SubstituteReviewSource | null;
  readonly translationsPending: boolean;
  readonly doesntFit: boolean;
}

export type AdminSubstituteListResult =
  | { readonly ok: true; readonly rows: readonly AdminSubstituteListRow[]; readonly total: number }
  | { readonly ok: false; readonly message: string };

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/**
 * One page of the Swaps list. A page past the end returns no rows and a
 * total of 0; the caller keeps the total it knew from an earlier page.
 */
export async function fetchAdminSubstituteList(
  client: SupabaseClient<Database>,
  filters: AdminSubstituteListFilters,
): Promise<AdminSubstituteListResult> {
  try {
    const query = filters.query.trim();
    const { data, error } = await client.rpc("admin_list_ingredient_substitutes", {
      ...(query === "" ? {} : { p_query: query }),
      p_not_reviewed: filters.notReviewed,
      p_used_live: filters.usedLive,
      p_translations_pending: filters.translationsPending,
      p_missing_na: filters.missingNa,
      p_doesnt_fit: filters.doesntFit,
      p_page: filters.page,
    });
    if (error) return { ok: false, message: error.message };
    const rows = data ?? [];
    return {
      ok: true,
      total: Number(rows[0]?.total_count ?? 0),
      rows: rows.map((row) => ({
        id: row.id,
        name: row.name,
        category: row.category,
        barCount: row.bar_count,
        naCount: row.na_count,
        reviewedAt: row.reviewed_at,
        source: toSource(row.source),
        translationsPending: row.translations_pending,
        doesntFit: row.doesnt_fit,
      })),
    };
  } catch (cause) {
    return { ok: false, message: errorMessage(cause) };
  }
}

// Editor detail (AC-3, AC-4) ------------------------------------------------------------

export interface AdminSubstituteIngredient {
  readonly id: string;
  readonly name: string;
  readonly category: string | null;
  /** Null = not reviewed. */
  readonly allergens: readonly Allergen[] | null;
  readonly reviewedAt: string | null;
  readonly source: SubstituteReviewSource | null;
}

export interface AdminSubstituteSwap {
  readonly substituteIngredientId: string;
  readonly name: string;
  readonly category: string | null;
  readonly allergens: readonly Allergen[] | null;
  readonly rank: number;
  readonly ratio: number;
  readonly note: string | null;
  readonly noteHash: string | null;
  /** Translation rows made from the current note (source_note_hash = note_hash). */
  readonly currentTranslationCount: number;
}

export type AdminSubstituteDetailResult =
  | {
      readonly ok: true;
      readonly ingredient: AdminSubstituteIngredient;
      /** Rank order. */
      readonly swaps: readonly AdminSubstituteSwap[];
      /** Non English supported locales: the "Translated n/total" total. */
      readonly translationLocaleCount: number;
    }
  | { readonly ok: false; readonly reason: "not_found" | "error"; readonly message: string };

interface SubstituteRowShape {
  readonly substitute_ingredient_id: string;
  readonly rank: number;
  readonly ratio: number;
  readonly note: string | null;
  readonly note_hash: string | null;
  readonly substitute: {
    readonly name: string;
    readonly category: string | null;
    readonly allergens: string[] | null;
  } | null;
  readonly ingredient_substitute_translations: readonly {
    readonly locale: string;
    readonly source_note_hash: string;
  }[];
}

function toSwap(row: SubstituteRowShape): AdminSubstituteSwap {
  return {
    substituteIngredientId: row.substitute_ingredient_id,
    name: row.substitute?.name ?? "",
    category: row.substitute?.category ?? null,
    allergens: toAllergenList(row.substitute?.allergens ?? null),
    rank: row.rank,
    ratio: Number(row.ratio),
    note: row.note,
    noteHash: row.note_hash,
    currentTranslationCount:
      row.note_hash === null
        ? 0
        : row.ingredient_substitute_translations.filter(
            (translation) => translation.source_note_hash === row.note_hash,
          ).length,
  };
}

/** One ingredient and its swaps in rank order, from tables any session can read. */
export async function fetchAdminSubstituteDetail(
  client: SupabaseClient<Database>,
  ingredientId: string,
): Promise<AdminSubstituteDetailResult> {
  if (!isUuid(ingredientId)) {
    return { ok: false, reason: "not_found", message: "not found" };
  }
  try {
    const [ingredientResult, swapsResult, localesResult] = await Promise.all([
      client
        .from("ingredients")
        .select("id, name, category, allergens, substitutes_reviewed_at, substitutes_source")
        .eq("id", ingredientId)
        .maybeSingle(),
      client
        .from("ingredient_substitutes")
        .select(
          "substitute_ingredient_id, rank, ratio, note, note_hash, substitute:ingredients!ingredient_substitutes_substitute_ingredient_id_fkey(name, category, allergens), ingredient_substitute_translations(locale, source_note_hash)",
        )
        .eq("ingredient_id", ingredientId)
        .order("rank"),
      client
        .from("supported_locales")
        .select("code", { count: "exact", head: true })
        .neq("code", "en"),
    ]);
    const failure = ingredientResult.error ?? swapsResult.error ?? localesResult.error;
    if (failure) return { ok: false, reason: "error", message: failure.message };
    const row = ingredientResult.data;
    if (row === null) return { ok: false, reason: "not_found", message: "not found" };
    return {
      ok: true,
      ingredient: {
        id: row.id,
        name: row.name,
        category: row.category,
        allergens: toAllergenList(row.allergens),
        reviewedAt: row.substitutes_reviewed_at,
        source: toSource(row.substitutes_source),
      },
      swaps: (swapsResult.data ?? []).map(toSwap),
      translationLocaleCount: localesResult.count ?? 0,
    };
  } catch (cause) {
    return { ok: false, reason: "error", message: errorMessage(cause) };
  }
}

// Add swap candidates (AC-5) ---------------------------------------------------------------

export interface SubstituteCandidate {
  readonly id: string;
  readonly name: string;
  readonly category: string | null;
  readonly allergens: readonly Allergen[] | null;
}

export type SubstituteCandidatesResult =
  | { readonly ok: true; readonly items: readonly SubstituteCandidate[] }
  | { readonly ok: false; readonly message: string };

const CANDIDATE_PAGE = 1000;

/**
 * Every ingredient, sorted by name then id (a stable order, so range paging
 * never skips or repeats a row), read in 1000 row pages until a short page.
 */
export async function fetchSubstituteCandidates(
  client: SupabaseClient<Database>,
): Promise<SubstituteCandidatesResult> {
  const readFrom = async (
    from: number,
    acc: readonly SubstituteCandidate[],
  ): Promise<SubstituteCandidatesResult> => {
    const { data, error } = await client
      .from("ingredients")
      .select("id, name, category, allergens")
      .order("name")
      .order("id")
      .range(from, from + CANDIDATE_PAGE - 1);
    if (error) return { ok: false, message: error.message };
    const page = (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category,
      allergens: toAllergenList(row.allergens),
    }));
    const items = [...acc, ...page];
    return page.length < CANDIDATE_PAGE
      ? { ok: true, items }
      : readFrom(from + CANDIDATE_PAGE, items);
  };
  try {
    return await readFrom(0, []);
  } catch (cause) {
    return { ok: false, message: errorMessage(cause) };
  }
}

// Validator (AC-9) ------------------------------------------------------------------

export type SubstituteListProblem =
  | "self"
  | "duplicate"
  | "category_not_set"
  | "alcoholic_for_non_alcoholic"
  | "bar_full"
  | "na_full"
  | "full"
  | "ratio_range"
  | "note_length";

export interface SubstituteListEntry {
  readonly substituteIngredientId: string;
  /** The substitute's current ingredients.category. */
  readonly category: string | null;
  readonly ratio: number;
  /** As typed: trimmed here, blank means no note. */
  readonly note: string | null;
}

export interface ValidateSubstituteListInput {
  readonly ingredientId: string;
  readonly ingredientCategory: string | null;
  /** On screen order: the bar (or only) section, then the non alcoholic one. */
  readonly swaps: readonly SubstituteListEntry[];
}

export interface RankedSubstitute {
  readonly substituteIngredientId: string;
  readonly rank: number;
  readonly ratio: number;
  readonly note: string | null;
}

export type SubstituteListValidation =
  | { readonly ok: true; readonly ranked: readonly RankedSubstitute[] }
  | {
      readonly ok: false;
      readonly errors: readonly {
        readonly index: number;
        readonly reason: SubstituteListProblem;
      }[];
    };

/**
 * The client copy of the save RPC's rules, reported per row (AC-9). Ranks
 * come from substituteRanks over the on screen order. On an alcoholic
 * ingredient, a substitute with no category counts as a bar swap, as
 * is_alcoholic_category does; the add picker blocks adding one (AC-5).
 */
export function validateSubstituteList(
  input: ValidateSubstituteListInput,
): SubstituteListValidation {
  const splits = isAlcoholicCategory(input.ingredientCategory);
  const ranks = substituteRanks(
    input.ingredientCategory,
    input.swaps.map((swap) => swap.category),
  );
  const errors = input.swaps.flatMap((swap, index) => {
    const rank = ranks[index] ?? 0;
    const barSwap = isAlcoholicCategory(swap.category);
    const reasons: readonly (SubstituteListProblem | null)[] = [
      swap.substituteIngredientId === input.ingredientId ? "self" : null,
      input.swaps.findIndex(
        (other) => other.substituteIngredientId === swap.substituteIngredientId,
      ) < index
        ? "duplicate"
        : null,
      !splits && swap.category === null ? "category_not_set" : null,
      !splits && swap.category !== null && isAlcoholicCategory(swap.category)
        ? "alcoholic_for_non_alcoholic"
        : null,
      splits && barSwap && rank > SUBSTITUTE_RULES.maxPerIngredient ? "bar_full" : null,
      splits &&
      !barSwap &&
      rank >= SUBSTITUTE_RULES.firstNonAlcoholicRank + SUBSTITUTE_RULES.maxNonAlcoholic
        ? "na_full"
        : null,
      !splits && rank > SUBSTITUTE_RULES.maxPerIngredient ? "full" : null,
      roundRatio(swap.ratio) < SUBSTITUTE_RULES.minRatio ||
      roundRatio(swap.ratio) > SUBSTITUTE_RULES.maxRatio ||
      !Number.isFinite(swap.ratio)
        ? "ratio_range"
        : null,
      (cleanNote(swap.note)?.length ?? 0) > SUBSTITUTE_RULES.maxNoteLength ? "note_length" : null,
    ];
    return reasons
      .filter((reason): reason is SubstituteListProblem => reason !== null)
      .map((reason) => ({ index, reason }));
  });
  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    ranked: input.swaps.map((swap, index) => ({
      substituteIngredientId: swap.substituteIngredientId,
      rank: ranks[index] ?? 0,
      ratio: roundRatio(swap.ratio),
      note: cleanNote(swap.note),
    })),
  };
}

// Writes (AC-6, AC-7) ------------------------------------------------------------------

export type AdminSubstituteWriteResult =
  { readonly ok: true } | { readonly ok: false; readonly message: string };

/** Replaces the ingredient's whole swap list in one call, all or nothing (AC-6). */
export async function saveAdminSubstitutes(
  client: SupabaseClient<Database>,
  ingredientId: string,
  swaps: readonly RankedSubstitute[],
): Promise<AdminSubstituteWriteResult> {
  try {
    const payload: Json = swaps.map((swap) => ({
      substitute_ingredient_id: swap.substituteIngredientId,
      rank: swap.rank,
      ratio: swap.ratio,
      note: swap.note,
    }));
    const { error } = await client.rpc("admin_set_ingredient_substitutes", {
      p_ingredient_id: ingredientId,
      p_swaps: payload,
    });
    return error ? { ok: false, message: error.message } : { ok: true };
  } catch (cause) {
    return { ok: false, message: errorMessage(cause) };
  }
}

/** Mark as not reviewed: clears the review stamp, keeps every swap (AC-7). */
export async function clearAdminSubstitutesReview(
  client: SupabaseClient<Database>,
  ingredientId: string,
): Promise<AdminSubstituteWriteResult> {
  try {
    const { error } = await client.rpc("admin_clear_ingredient_substitutes_review", {
      p_ingredient_id: ingredientId,
    });
    return error ? { ok: false, message: error.message } : { ok: true };
  } catch (cause) {
    return { ok: false, message: errorMessage(cause) };
  }
}

// Editor sections (AC-3, AC-13) ---------------------------------------------------------

export type DoesntFitReason = "alcoholic" | "category_not_set";

/**
 * Where a substitute belongs on the editor, judged by its current category.
 * "bar" is the bar section of an alcoholic ingredient, or the only section of
 * any other ingredient. A non alcoholic ingredient can't hold an alcoholic
 * substitute or one with no category: those don't fit anymore.
 */
export type SubstitutePlacement =
  | { readonly section: "bar" | "na" }
  | { readonly section: "doesnt_fit"; readonly reason: DoesntFitReason };

export function placeSubstitute(
  ingredientCategory: string | null,
  substituteCategory: string | null,
): SubstitutePlacement {
  if (isAlcoholicCategory(ingredientCategory)) {
    return { section: isAlcoholicCategory(substituteCategory) ? "bar" : "na" };
  }
  if (substituteCategory === null) return { section: "doesnt_fit", reason: "category_not_set" };
  return isAlcoholicCategory(substituteCategory)
    ? { section: "doesnt_fit", reason: "alcoholic" }
    : { section: "bar" };
}

export interface SubstituteEditorSections<T> {
  readonly bar: readonly T[];
  readonly na: readonly T[];
  readonly doesntFit: readonly { readonly item: T; readonly reason: DoesntFitReason }[];
  /** A row changed section, so the list differs from what is stored (AC-13). */
  readonly moved: boolean;
}

/**
 * Splits loaded swaps into editor sections by their current category (AC-13).
 * Rows still in their stored section keep rank order; a row whose substitute
 * moved between alcoholic and non alcoholic goes to the end of its new
 * section, in its old rank order.
 */
export function sectionSubstitutes<
  T extends { readonly rank: number; readonly category: string | null },
>(ingredientCategory: string | null, swaps: readonly T[]): SubstituteEditorSections<T> {
  const placed = [...swaps]
    .sort((a, b) => a.rank - b.rank)
    .map((item) => ({
      item,
      placement: placeSubstitute(ingredientCategory, item.category),
      stored:
        item.rank < SUBSTITUTE_RULES.firstNonAlcoholicRank ? ("bar" as const) : ("na" as const),
    }));
  const inSection = (section: "bar" | "na") => [
    ...placed.filter((row) => row.placement.section === section && row.stored === section),
    ...placed.filter((row) => row.placement.section === section && row.stored !== section),
  ];
  return {
    bar: inSection("bar").map((row) => row.item),
    na: inSection("na").map((row) => row.item),
    doesntFit: placed.flatMap((row) =>
      row.placement.section === "doesnt_fit"
        ? [{ item: row.item, reason: row.placement.reason }]
        : [],
    ),
    moved: placed.some(
      (row) => row.placement.section !== "doesnt_fit" && row.placement.section !== row.stored,
    ),
  };
}

export type CandidateBlock = "alcoholic" | "category_not_set" | "bar_full" | "na_full" | "full";

/**
 * Why the Add swap picker shows a candidate disabled, or null when it can be
 * added (AC-5). Counts are the sections on screen. Staples are allowed.
 */
export function substituteCandidateBlock(input: {
  readonly ingredientCategory: string | null;
  readonly candidateCategory: string | null;
  readonly barCount: number;
  readonly naCount: number;
}): CandidateBlock | null {
  if (input.candidateCategory === null) return "category_not_set";
  const placement = placeSubstitute(input.ingredientCategory, input.candidateCategory);
  if (placement.section === "doesnt_fit") return placement.reason;
  if (placement.section === "na") {
    return input.naCount >= SUBSTITUTE_RULES.maxNonAlcoholic ? "na_full" : null;
  }
  if (input.barCount < SUBSTITUTE_RULES.maxPerIngredient) return null;
  return isAlcoholicCategory(input.ingredientCategory) ? "bar_full" : "full";
}
