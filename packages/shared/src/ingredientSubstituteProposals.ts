// Pure logic for the spec 0065 swap seeding pipeline (AC-13):
// propose-ingredient-substitutes.ts cleans Haiku's picks with
// sanitizeProposedSubstitutes, and apply-ingredient-substitutes.ts checks
// the reviewed file with validateSubstituteReviewFile, then writes the
// SQL editor file with buildSubstitutesApplySql. Kept out of the index
// barrel: only those scripts use it.
// Spec 0076 (make it a mocktail) adds non alcoholic swaps for alcoholic
// ingredients: bar swaps take ranks 1 to 5 and non alcoholic swaps ranks 6
// to 8, told apart by the substitute's category (AC-13, AC-17).
// Spec: docs/specs/0065-ingredient-substitution-suggestions/index.md
// Spec: docs/specs/0076-make-it-mocktail/index.md
import { z } from "zod/v4";
import { isAlcoholicCategory } from "./ingredientCategory";

/** Mirrors the ingredient_substitutes checks (spec 0065 AC-15, spec 0076 AC-14). */
export const SUBSTITUTE_RULES = {
  /** Bar swaps per ingredient, ranks 1 to 5. */
  maxPerIngredient: 5,
  /** Non alcoholic swaps per alcoholic ingredient, ranks 6 to 8. */
  maxNonAlcoholic: 3,
  firstNonAlcoholicRank: 6,
  minRatio: 0.25,
  maxRatio: 4,
  maxNoteLength: 120,
} as const;

export const SubstituteProposalSchema = z.object({
  /** The substitute's ingredient id. */
  id: z.guid(),
  /** For the reviewer; never written. */
  name: z.string(),
  ratio: z.number(),
  note: z.string().nullable(),
});

export const SubstituteReviewEntrySchema = z.object({
  /** The ingredient that is out. */
  id: z.guid(),
  /** For the reviewer; never written. */
  name: z.string(),
  category: z.string().nullable(),
  /** Set to true once you have checked this entry; apply skips the rest. */
  reviewed: z.boolean(),
  /**
   * Best first: array order is the rank. For an alcoholic ingredient, the
   * alcoholic swaps rank 1 to 5 in their order here and the non alcoholic
   * ones 6 to 8. An empty list means no good substitute.
   */
  substitutes: z.array(SubstituteProposalSchema),
});

export type SubstituteProposal = z.infer<typeof SubstituteProposalSchema>;
export type SubstituteReviewEntry = z.infer<typeof SubstituteReviewEntrySchema>;

export interface ReviewedSubstitute {
  readonly substituteIngredientId: string;
  readonly rank: number;
  readonly ratio: number;
  readonly note: string | null;
}

export interface ReviewedIngredientSubstitutes {
  readonly ingredientId: string;
  readonly name: string;
  readonly substitutes: readonly ReviewedSubstitute[];
}

export type SubstituteReviewValidation =
  | {
      readonly ok: true;
      readonly entries: readonly ReviewedIngredientSubstitutes[];
      /** Names of entries left out because they are not marked reviewed. */
      readonly unreviewed: readonly string[];
    }
  | { readonly ok: false; readonly errors: readonly string[] };

/** Rounds to numeric(4, 2), as the column stores it. */
export function roundRatio(ratio: number): number {
  return Math.round(ratio * 100) / 100;
}

/** Trimmed note, or null when blank (the DB rejects a blank note, AC-15). */
export function cleanNote(note: string | null): string | null {
  const trimmed = note?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

/**
 * The rank of each swap, in order (spec 0076 AC-13, AC-17). For an alcoholic
 * ingredient, swaps to an alcoholic ingredient count up from 1 and swaps to a
 * non alcoholic one count up from 6, each in list order. For any other
 * ingredient, every swap counts up from 1. Caps are checked by the caller.
 */
export function substituteRanks(
  ingredientCategory: string | null,
  substituteCategories: readonly (string | null)[],
): number[] {
  const splits = isAlcoholicCategory(ingredientCategory);
  return substituteCategories
    .reduce<{
      readonly ranks: readonly number[];
      readonly bar: number;
      readonly nonAlcoholic: number;
    }>(
      (acc, category) =>
        splits && !isAlcoholicCategory(category)
          ? {
              ...acc,
              ranks: [...acc.ranks, SUBSTITUTE_RULES.firstNonAlcoholicRank + acc.nonAlcoholic],
              nonAlcoholic: acc.nonAlcoholic + 1,
            }
          : { ...acc, ranks: [...acc.ranks, 1 + acc.bar], bar: acc.bar + 1 },
      { ranks: [], bar: 0, nonAlcoholic: 0 },
    )
    .ranks.slice();
}

/** Category of every catalog ingredient by id (null when not classified). */
export type CatalogCategories = ReadonlyMap<string, string | null>;

function categoryOf(catalog: CatalogCategories, id: string): string | null {
  return catalog.get(id) ?? null;
}

function countErrors(
  label: string,
  entry: SubstituteReviewEntry,
  catalog: CatalogCategories,
): readonly string[] {
  const alcoholicSwaps = entry.substitutes.filter((substitute) =>
    isAlcoholicCategory(categoryOf(catalog, substitute.id)),
  ).length;
  const nonAlcoholicSwaps = entry.substitutes.length - alcoholicSwaps;

  if (!isAlcoholicCategory(categoryOf(catalog, entry.id))) {
    return [
      ...(entry.substitutes.length > SUBSTITUTE_RULES.maxPerIngredient
        ? [`${label}: ${entry.substitutes.length} substitutes, at most 5 allowed`]
        : []),
      ...(alcoholicSwaps > 0
        ? [`${label}: ${alcoholicSwaps} alcoholic substitutes for a non alcoholic ingredient`]
        : []),
    ];
  }
  return [
    ...(alcoholicSwaps > SUBSTITUTE_RULES.maxPerIngredient
      ? [`${label}: ${alcoholicSwaps} bar substitutes, at most 5 allowed`]
      : []),
    ...(nonAlcoholicSwaps > SUBSTITUTE_RULES.maxNonAlcoholic
      ? [`${label}: ${nonAlcoholicSwaps} non alcoholic substitutes, at most 3 allowed`]
      : []),
  ];
}

function substituteErrors(
  entry: SubstituteReviewEntry,
  catalog: CatalogCategories,
): readonly string[] {
  const label = `${entry.id} (${entry.name})`;
  const ids = entry.substitutes.map((substitute) => substitute.id);
  return [
    ...(catalog.has(entry.id) ? [] : [`${label}: not an ingredient in the catalog`]),
    ...countErrors(label, entry, catalog),
    ...entry.substitutes.flatMap((substitute, index) => {
      const at = `${label} substitute ${index + 1} (${substitute.name})`;
      const ratio = roundRatio(substitute.ratio);
      const note = cleanNote(substitute.note);
      return [
        ...(substitute.id === entry.id ? [`${at}: swaps the ingredient for itself`] : []),
        ...(ids.indexOf(substitute.id) !== index ? [`${at}: listed twice`] : []),
        ...(catalog.has(substitute.id) ? [] : [`${at}: not an ingredient in the catalog`]),
        ...(ratio < SUBSTITUTE_RULES.minRatio || ratio > SUBSTITUTE_RULES.maxRatio
          ? [`${at}: ratio ${substitute.ratio} is outside 0.25 to 4`]
          : []),
        ...(note !== null && note.length > SUBSTITUTE_RULES.maxNoteLength
          ? [`${at}: note is ${note.length} characters, at most 120 allowed`]
          : []),
      ];
    }),
  ];
}

/**
 * Checks the reviewed file against every DB rule (AC-13, AC-15). Entries not
 * marked reviewed are left out and listed; any error in a reviewed entry
 * rejects the whole file so nothing half applies. Categories come from the
 * catalog, never from the file, so editing a category there changes nothing.
 */
export function validateSubstituteReviewFile(
  value: unknown,
  catalog: CatalogCategories,
): SubstituteReviewValidation {
  const parsed = z.array(SubstituteReviewEntrySchema).safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    };
  }

  const entries = parsed.data;
  const ids = entries.map((entry) => entry.id);
  const duplicates = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))].map(
    (id) => `${id}: appears more than once`,
  );
  const reviewed = entries.filter((entry) => entry.reviewed);
  const errors = [...duplicates, ...reviewed.flatMap((entry) => substituteErrors(entry, catalog))];
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    entries: reviewed.map((entry) => {
      const ranks = substituteRanks(
        categoryOf(catalog, entry.id),
        entry.substitutes.map((substitute) => categoryOf(catalog, substitute.id)),
      );
      return {
        ingredientId: entry.id,
        name: entry.name,
        substitutes: entry.substitutes
          .map((substitute, index) => ({
            substituteIngredientId: substitute.id,
            rank: ranks[index] ?? index + 1,
            ratio: roundRatio(substitute.ratio),
            note: cleanNote(substitute.note),
          }))
          .sort((a, b) => a.rank - b.rank),
      };
    }),
    unreviewed: entries.filter((entry) => !entry.reviewed).map((entry) => entry.name),
  };
}

export interface CatalogIngredientRef {
  readonly id: string;
  readonly name: string;
  readonly category: string | null;
}

/**
 * Keeps the swaps the DB can hold, in order (spec 0076 AC-13): for an
 * alcoholic ingredient the first 5 alcoholic swaps, then the first 3 non
 * alcoholic ones; for any other ingredient the first 5 swaps, all non
 * alcoholic (an alcoholic swap is never offered for a non alcoholic one).
 */
function capByKind<T extends { readonly id: string }>(
  ingredientCategory: string | null,
  picks: readonly T[],
  catalog: ReadonlyMap<string, CatalogIngredientRef>,
): T[] {
  const alcoholic = (pick: T) => isAlcoholicCategory(catalog.get(pick.id)?.category ?? null);
  const nonAlcoholic = picks.filter((pick) => !alcoholic(pick));
  return isAlcoholicCategory(ingredientCategory)
    ? [
        ...picks.filter(alcoholic).slice(0, SUBSTITUTE_RULES.maxPerIngredient),
        ...nonAlcoholic.slice(0, SUBSTITUTE_RULES.maxNonAlcoholic),
      ]
    : nonAlcoholic.slice(0, SUBSTITUTE_RULES.maxPerIngredient);
}

/**
 * Haiku's picks for one ingredient, made safe to review: unknown or self
 * picks and repeats dropped, ratios rounded and out of range ones dropped,
 * notes trimmed (over long ones cut to null so you write your own), then
 * capped by kind (`capByKind`): bar swaps first, then non alcoholic ones,
 * each in Haiku's order.
 */
export function sanitizeProposedSubstitutes(
  ingredient: { readonly id: string; readonly category: string | null },
  picks: readonly { readonly id: string; readonly ratio: number; readonly note: string | null }[],
  catalog: ReadonlyMap<string, CatalogIngredientRef>,
): SubstituteProposal[] {
  const cleaned = picks
    .filter(
      (pick, index) =>
        pick.id !== ingredient.id &&
        catalog.has(pick.id) &&
        picks.findIndex((other) => other.id === pick.id) === index,
    )
    .map((pick) => ({ ...pick, ratio: roundRatio(pick.ratio), note: cleanNote(pick.note) }))
    .filter(
      (pick) => pick.ratio >= SUBSTITUTE_RULES.minRatio && pick.ratio <= SUBSTITUTE_RULES.maxRatio,
    );
  return capByKind(ingredient.category, cleaned, catalog).map((pick) => ({
    id: pick.id,
    name: catalog.get(pick.id)?.name ?? "",
    ratio: pick.ratio,
    note:
      pick.note !== null && pick.note.length <= SUBSTITUTE_RULES.maxNoteLength ? pick.note : null,
  }));
}

/** A Postgres string literal. */
export function sqlLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * The SQL editor file for the reviewed entries (AC-13): one transaction that,
 * per ingredient, deletes its swap rows (their translations cascade), inserts
 * the reviewed ones, and sets substitutes_reviewed_at, also for an ingredient
 * reviewed with zero swaps.
 */
export function buildSubstitutesApplySql(
  entries: readonly ReviewedIngredientSubstitutes[],
): string {
  const blocks = entries.map((entry) => {
    const id = sqlLiteral(entry.ingredientId);
    const insert =
      entry.substitutes.length === 0
        ? []
        : [
            "insert into public.ingredient_substitutes (ingredient_id, substitute_ingredient_id, rank, ratio, note) values",
            entry.substitutes
              .map(
                (substitute) =>
                  `  (${id}, ${sqlLiteral(substitute.substituteIngredientId)}, ${substitute.rank}, ${substitute.ratio.toFixed(2)}, ${
                    substitute.note === null ? "null" : sqlLiteral(substitute.note)
                  })`,
              )
              .join(",\n") + ";",
          ];
    return [
      `-- ${entry.name.replace(/\s+/g, " ")}`,
      `delete from public.ingredient_substitutes where ingredient_id = ${id};`,
      ...insert,
      `update public.ingredients set substitutes_reviewed_at = now() where id = ${id};`,
    ].join("\n");
  });

  return [
    "-- Generated by apply-ingredient-substitutes.ts (spec 0065 AC-13).",
    "-- Paste into the Supabase SQL editor. All or nothing: any error rolls everything back.",
    "begin;",
    "",
    blocks.join("\n\n"),
    "",
    "commit;",
    "",
  ].join("\n");
}

export interface SubstituteNoteTranslationSqlRow {
  readonly ingredientId: string;
  readonly substituteIngredientId: string;
  readonly locale: string;
  readonly note: string;
  readonly sourceNoteHash: string;
}

/**
 * The SQL editor file for translated swap notes (AC-14). Each row is upserted
 * only while its swap still exists with the same note_hash, so a swap that
 * was reapplied or edited since the run is skipped rather than failing the
 * whole file or storing a stale note.
 */
export function buildSubstituteNoteTranslationsSql(
  rows: readonly SubstituteNoteTranslationSqlRow[],
): string {
  const values = rows
    .map(
      (row) =>
        `  (${sqlLiteral(row.ingredientId)}::uuid, ${sqlLiteral(row.substituteIngredientId)}::uuid, ${sqlLiteral(row.locale)}, ${sqlLiteral(row.note)}, ${sqlLiteral(row.sourceNoteHash)})`,
    )
    .join(",\n");
  return [
    "-- Generated by translate-catalog.ts (spec 0065 AC-14).",
    "-- Paste into the Supabase SQL editor. All or nothing: any error rolls everything back.",
    "begin;",
    "",
    "insert into public.ingredient_substitute_translations",
    "  (ingredient_id, substitute_ingredient_id, locale, note, source_note_hash)",
    "select v.ingredient_id, v.substitute_ingredient_id, v.locale, v.note, v.source_note_hash",
    "from (values",
    values,
    ") as v (ingredient_id, substitute_ingredient_id, locale, note, source_note_hash)",
    "join public.ingredient_substitutes s",
    "  on s.ingredient_id = v.ingredient_id",
    "  and s.substitute_ingredient_id = v.substitute_ingredient_id",
    "  and s.note_hash = v.source_note_hash",
    "on conflict (ingredient_id, substitute_ingredient_id, locale) do update",
    "  set note = excluded.note, source_note_hash = excluded.source_note_hash;",
    "",
    "commit;",
    "",
  ].join("\n");
}
