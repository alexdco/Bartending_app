// Pure validation for the reviewed ingredient price tier file (spec 0106,
// AC-2 and AC-3). propose-ingredient-price-tiers.ts checks Haiku's output with
// it, and apply-ingredient-price-tiers.ts checks the reviewed file again
// before the RPC. Server only: kept out of the index barrel and exposed as
// the `@bartendingapp/shared/ingredient-price-tier-proposals` subpath.
// Spec: docs/specs/0106-starter-kit-budget-tier/index.md
import { z } from "zod/v4";
import { PRICE_TIERS, type PriceTier } from "./priceTier";

export const IngredientPriceTierProposalSchema = z.object({
  id: z.guid(),
  /** English name, for the reviewer; stripped before the RPC. */
  name: z.string(),
  /** For the reviewer and the sort; null when not classified yet. The RPC checks the live row again. */
  category: z.string().nullable(),
  tier: z.enum(PRICE_TIERS),
  /** One line on why, for the reviewer; never sent. */
  reason: z.string(),
  /** Review this row first: near a band edge, a vague name, or a house made item. */
  needsCheck: z.boolean(),
});

export type IngredientPriceTierProposal = z.infer<typeof IngredientPriceTierProposalSchema>;

/** The shape `apply_ingredient_price_tiers(proposals jsonb)` reads. */
export interface IngredientPriceTierPayloadRow {
  readonly id: string;
  readonly price_tier: PriceTier;
}

export type PriceTierProposalValidation =
  | { readonly ok: true; readonly proposals: readonly IngredientPriceTierProposal[] }
  | { readonly ok: false; readonly errors: readonly string[] };

function duplicateIdErrors(ids: readonly string[]): readonly string[] {
  return [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))].map(
    (id) => `${id}: appears more than once`,
  );
}

/** AC-3: checks the whole file; any error rejects everything. */
export function validateIngredientPriceTierProposals(value: unknown): PriceTierProposalValidation {
  const parsed = z.array(IngredientPriceTierProposalSchema).safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    };
  }
  const errors = duplicateIdErrors(parsed.data.map((proposal) => proposal.id));
  return errors.length > 0 ? { ok: false, errors } : { ok: true, proposals: parsed.data };
}

/** AC-3: only `{ id, price_tier }` reaches the database. Call on validated rows. */
export function toIngredientPriceTierPayload(
  proposals: readonly IngredientPriceTierProposal[],
): readonly IngredientPriceTierPayloadRow[] {
  return proposals.map(({ id, tier }) => ({ id, price_tier: tier }));
}

/**
 * AC-2 review order: needsCheck rows first, then by category (unclassified
 * last), then by English name, then id.
 */
export function sortForReview<
  T extends {
    readonly id: string;
    readonly name: string;
    readonly category: string | null;
    readonly needsCheck: boolean;
  },
>(rows: readonly T[]): readonly T[] {
  const byCategory = (a: string | null, b: string | null): number =>
    a === b ? 0 : a === null ? 1 : b === null ? -1 : a.localeCompare(b, "en");
  return [...rows].sort(
    (a, b) =>
      Number(b.needsCheck) - Number(a.needsCheck) ||
      byCategory(a.category, b.category) ||
      a.name.localeCompare(b.name, "en") ||
      a.id.localeCompare(b.id),
  );
}
