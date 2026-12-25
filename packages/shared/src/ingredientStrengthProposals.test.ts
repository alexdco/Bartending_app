import { describe, expect, it } from "vitest";
import {
  sortForReview,
  toIngredientStrengthPayload,
  validateIngredientStrengthProposals,
} from "./ingredientStrengthProposals";

const gin = {
  id: "1c7d4a6f-8e1b-4d2f-8a7b-2b3c4d5e6f70",
  name: "Gin",
  category: "spirit",
  abv: 40,
  reason: "London dry gin is usually 40 to 47%.",
  needsCheck: true,
};
const lime = {
  id: "0b6c3f5e-7d0a-4c1e-9f6a-1a2b3c4d5e6f",
  name: "Lime",
  category: "citrus",
  volumeRole: "liquid",
  reason: "Often juiced.",
  needsCheck: true,
};
const ice = {
  id: "2d8e5b70-9f2c-4e3a-9b8c-3c4d5e6f7081",
  name: "Ice",
  category: "other",
  volumeRole: "garnish",
  reason: "Ice adds no drinkable volume as listed.",
  needsCheck: false,
};

describe("validateIngredientStrengthProposals", () => {
  it("accepts a good file, abv 0 and one decimal included", () => {
    const result = validateIngredientStrengthProposals([
      gin,
      lime,
      ice,
      { ...gin, id: "3e9f6c81-a03d-4f4b-8c9d-4d5e6f708192", name: "NA beer", abv: 0 },
      { ...gin, id: "4fa07d92-b14e-4a5c-9dae-5e6f708192a3", name: "Campari", abv: 24.5 },
    ]);
    expect(result.ok).toBe(true);
  });

  it("rejects an abv outside 0 to 100", () => {
    expect(validateIngredientStrengthProposals([{ ...gin, abv: 101 }])).toEqual({
      ok: false,
      errors: [`${gin.id} (Gin): abv 101 is outside 0 to 100`],
    });
    expect(validateIngredientStrengthProposals([{ ...gin, abv: -1 }]).ok).toBe(false);
  });

  it("rejects an abv with more than one decimal", () => {
    expect(validateIngredientStrengthProposals([{ ...gin, abv: 40.25 }])).toEqual({
      ok: false,
      errors: [`${gin.id} (Gin): abv 40.25 has more than one decimal`],
    });
  });

  it("rejects an abv on a non alcoholic row and a volumeRole on an alcoholic row", () => {
    expect(validateIngredientStrengthProposals([{ ...lime, abv: 0 }]).ok).toBe(false);
    expect(validateIngredientStrengthProposals([{ ...gin, volumeRole: "liquid" }])).toEqual({
      ok: false,
      errors: [`${gin.id} (Gin): volumeRole on an alcoholic row`],
    });
  });

  it("rejects a row missing the field its category needs", () => {
    const ginNoAbv = { ...gin, abv: undefined };
    const limeNoRole = { ...lime, volumeRole: undefined };
    expect(validateIngredientStrengthProposals([ginNoAbv, limeNoRole])).toEqual({
      ok: false,
      errors: [
        `${gin.id} (Gin): alcoholic row needs an abv`,
        `${lime.id} (Lime): non alcoholic row needs a volumeRole`,
      ],
    });
  });

  it("treats wine_beer and liqueur as alcoholic", () => {
    expect(validateIngredientStrengthProposals([{ ...lime, category: "wine_beer" }]).ok).toBe(
      false,
    );
    expect(validateIngredientStrengthProposals([{ ...gin, category: "liqueur" }]).ok).toBe(true);
  });

  it("rejects a duplicate id, an unknown role, a null category, and a bad id", () => {
    expect(validateIngredientStrengthProposals([gin, gin])).toEqual({
      ok: false,
      errors: [`${gin.id}: appears more than once`],
    });
    expect(validateIngredientStrengthProposals([{ ...lime, volumeRole: "solid" }]).ok).toBe(false);
    expect(validateIngredientStrengthProposals([{ ...lime, category: null }]).ok).toBe(false);
    expect(validateIngredientStrengthProposals([{ ...gin, id: "gin" }]).ok).toBe(false);
  });

  it("rejects a non array", () => {
    expect(validateIngredientStrengthProposals({ gin }).ok).toBe(false);
  });
});

describe("toIngredientStrengthPayload", () => {
  it("sends only id with abv or volume_role", () => {
    const result = validateIngredientStrengthProposals([gin, ice]);
    if (!result.ok) throw new Error("expected valid");
    expect(toIngredientStrengthPayload(result.proposals)).toEqual([
      { id: gin.id, abv: 40 },
      { id: ice.id, volume_role: "garnish" },
    ]);
  });
});

describe("sortForReview", () => {
  it("puts needsCheck rows first, then sorts by name", () => {
    expect(sortForReview([ice, lime, gin]).map((r) => r.name)).toEqual(["Gin", "Lime", "Ice"]);
  });
});
