import { describe, expect, it } from "vitest";
import {
  sortForReview,
  toIngredientPriceTierPayload,
  validateIngredientPriceTierProposals,
  type IngredientPriceTierProposal,
} from "./ingredientPriceTierProposals";

const ID_A = "11111111-1111-4111-8111-111111111111";
const ID_B = "22222222-2222-4222-8222-222222222222";
const ID_C = "33333333-3333-4333-8333-333333333333";

const proposal = (
  overrides: Partial<IngredientPriceTierProposal> = {},
): IngredientPriceTierProposal => ({
  id: ID_A,
  name: "Vodka",
  category: "spirit",
  tier: "budget",
  reason: "Smirnoff and similar sit under $20.",
  needsCheck: false,
  ...overrides,
});

describe("validateIngredientPriceTierProposals (spec 0106 AC-3)", () => {
  it("accepts a valid file, a null category included", () => {
    const rows = [proposal(), proposal({ id: ID_B, category: null, tier: "premium" })];
    expect(validateIngredientPriceTierProposals(rows)).toEqual({ ok: true, proposals: rows });
  });

  it("rejects an unknown tier before any network call", () => {
    const result = validateIngredientPriceTierProposals([proposal({ tier: "cheap" as never })]);
    expect(result.ok).toBe(false);
  });

  it("rejects a duplicate id and lists it", () => {
    const result = validateIngredientPriceTierProposals([proposal(), proposal({ tier: "mid" })]);
    expect(result).toEqual({ ok: false, errors: [`${ID_A}: appears more than once`] });
  });

  it("rejects a non uuid id, a missing field, and a non array", () => {
    expect(validateIngredientPriceTierProposals([proposal({ id: "gin" })]).ok).toBe(false);
    const noReason = { ...proposal(), reason: undefined };
    expect(validateIngredientPriceTierProposals([noReason]).ok).toBe(false);
    expect(validateIngredientPriceTierProposals({}).ok).toBe(false);
  });

  it("lists every error, not just the first", () => {
    const result = validateIngredientPriceTierProposals([
      proposal({ tier: "x" as never }),
      proposal({ id: ID_B, needsCheck: "yes" as never }),
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors).toHaveLength(2);
  });
});

describe("toIngredientPriceTierPayload (spec 0106 AC-3)", () => {
  it("sends only id and price_tier", () => {
    expect(toIngredientPriceTierPayload([proposal({ tier: "mid" })])).toEqual([
      { id: ID_A, price_tier: "mid" },
    ]);
  });
});

describe("sortForReview (spec 0106 AC-2)", () => {
  it("puts needsCheck rows first, then category with unclassified last, then English name", () => {
    const rows = [
      proposal({ id: ID_A, name: "Gin", category: "spirit" }),
      proposal({ id: ID_B, name: "Amaretto", category: "liqueur" }),
      proposal({ id: ID_C, name: "Red Wine", category: "wine_beer", needsCheck: true }),
      proposal({ id: "44444444-4444-4444-8444-444444444444", name: "Aquavit", category: null }),
      proposal({ id: "55555555-5555-4555-8555-555555555555", name: "Bourbon", category: "spirit" }),
    ];
    expect(sortForReview(rows).map((row) => row.name)).toEqual([
      "Red Wine",
      "Amaretto",
      "Bourbon",
      "Gin",
      "Aquavit",
    ]);
  });
});
