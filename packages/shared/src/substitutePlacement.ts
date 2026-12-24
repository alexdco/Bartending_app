// The swap placement rule (specs 0065, 0076, 0087): caps, rank ranges, and
// the rank each swap takes. Zod free, so the web admin editor can use it
// through the barrel; ingredientSubstituteProposals.ts re-exports it for the
// seed scripts. The admin_set_ingredient_substitutes RPC is its one database
// side check (spec 0087 AC-9).
// Spec: docs/specs/0087-swap-editing-admin-page/index.md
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
