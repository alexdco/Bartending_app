// Pure validation for the reviewed ingredient strength file (spec 0078,
// AC-10). propose-ingredient-strength.ts checks Haiku's output with it and
// apply-ingredient-strength.ts checks the reviewed file again before the RPC.
// Kept out of the index barrel: only those scripts use it.
// Spec: docs/specs/0078-drink-strength-estimate/index.md
import { z } from "zod/v4";
import { INGREDIENT_CATEGORIES, isAlcoholicCategory } from "./ingredientCategory";
import { VOLUME_ROLES, type VolumeRole } from "./recipes";

export const IngredientStrengthProposalSchema = z.object({
  id: z.guid(),
  /** For the reviewer; stripped before the RPC. */
  name: z.string(),
  /** Decides which field the row must carry. The RPC checks the live category again. */
  category: z.enum(INGREDIENT_CATEGORIES),
  /** Alcoholic categories only. */
  abv: z.number().optional(),
  /** Non alcoholic categories only. */
  volumeRole: z.enum(VOLUME_ROLES).optional(),
  /** One line on why, for the reviewer; never sent. */
  reason: z.string(),
  /** Review this row first: generic name, market dependent ABV, or juiced and garnish. */
  needsCheck: z.boolean(),
});

export type IngredientStrengthProposal = z.infer<typeof IngredientStrengthProposalSchema>;

/** The shape `apply_ingredient_strength(proposals jsonb)` reads. */
export type IngredientStrengthPayloadRow =
  | { readonly id: string; readonly abv: number }
  | { readonly id: string; readonly volume_role: VolumeRole };

export type ProposalValidation<T> =
  | { readonly ok: true; readonly proposals: readonly T[] }
  | { readonly ok: false; readonly errors: readonly string[] };

function duplicateIdErrors(ids: readonly string[]): readonly string[] {
  return [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))].map(
    (id) => `${id}: appears more than once`,
  );
}

function hasOneDecimalAtMost(value: number): boolean {
  return Math.round(value * 10) / 10 === value;
}

function rowErrors(proposal: IngredientStrengthProposal): readonly string[] {
  const label = `${proposal.id} (${proposal.name})`;
  const alcoholic = isAlcoholicCategory(proposal.category);
  const { abv, volumeRole } = proposal;

  if (alcoholic) {
    return [
      ...(volumeRole !== undefined ? [`${label}: volumeRole on an alcoholic row`] : []),
      ...(abv === undefined ? [`${label}: alcoholic row needs an abv`] : []),
      ...(abv !== undefined && (abv < 0 || abv > 100)
        ? [`${label}: abv ${abv} is outside 0 to 100`]
        : []),
      ...(abv !== undefined && !hasOneDecimalAtMost(abv)
        ? [`${label}: abv ${abv} has more than one decimal`]
        : []),
    ];
  }
  return [
    ...(abv !== undefined ? [`${label}: abv on a non alcoholic row`] : []),
    ...(volumeRole === undefined ? [`${label}: non alcoholic row needs a volumeRole`] : []),
  ];
}

/** Checks the whole file; any error rejects everything (AC-10). */
export function validateIngredientStrengthProposals(
  value: unknown,
): ProposalValidation<IngredientStrengthProposal> {
  const parsed = z.array(IngredientStrengthProposalSchema).safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    };
  }

  const errors = [
    ...duplicateIdErrors(parsed.data.map((p) => p.id)),
    ...parsed.data.flatMap(rowErrors),
  ];
  return errors.length > 0 ? { ok: false, errors } : { ok: true, proposals: parsed.data };
}

/**
 * Only `{ id, abv }` or `{ id, volume_role }` reaches the database; name,
 * category, reason, and needsCheck stay local. Call on validated rows.
 */
export function toIngredientStrengthPayload(
  proposals: readonly IngredientStrengthProposal[],
): readonly IngredientStrengthPayloadRow[] {
  return proposals.map(({ id, abv, volumeRole }) =>
    abv !== undefined ? { id, abv } : { id, volume_role: volumeRole ?? "liquid" },
  );
}

/** Review file order: rows to check first, then by name, then id. */
export function sortForReview<
  T extends { readonly id: string; readonly name: string; readonly needsCheck: boolean },
>(rows: readonly T[]): readonly T[] {
  return [...rows].sort(
    (a, b) =>
      Number(b.needsCheck) - Number(a.needsCheck) ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id),
  );
}
