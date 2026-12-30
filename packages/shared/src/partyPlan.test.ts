import { describe, expect, it } from "vitest";
import {
  bottleCount,
  canSendPlan,
  formatPartyDate,
  isAsNeededOnly,
  mergePartyList,
  parsePartyDateInput,
  parsePlanInteger,
  planDrinkBatches,
  quantityParts,
  reconcileTicks,
  splitServings,
  toSendItems,
  validatePlanName,
  type PartyPlanDrinkInput,
  type PlanSheetInput,
} from "./partyPlan";
import type { RecipeDetail, RecipeIngredientDetail } from "./recipes";

type IngredientSpec = Pick<RecipeIngredientDetail, "ingredientId" | "amountValue" | "amountUnit"> &
  Partial<RecipeIngredientDetail>;

function ingredient(spec: IngredientSpec): RecipeIngredientDetail {
  return {
    name: spec.ingredientId,
    measure: spec.measure ?? null,
    sortOrder: 0,
    amountMaxValue: null,
    category: "spirit",
    isStaple: false,
    allergens: null,
    swapsReviewed: false,
    swaps: [],
    naSwaps: [],
    abv: null,
    volumeRole: null,
    noMeasureReviewed: false,
    ...spec,
  };
}

function recipe(
  id: string,
  ingredients: RecipeIngredientDetail[],
  extra: Partial<RecipeDetail> = {},
): RecipeDetail {
  return {
    id,
    name: id,
    baseName: id,
    instructions: "",
    imageUrl: null,
    alcoholicStatus: "Alcoholic",
    glass: null,
    method: null,
    straining: null,
    ingredients,
    flavorProfile: [],
    isFavorited: false,
    isCocktailDbRecipe: false,
    drinkStyle: null,
    drinkStyleNote: null,
    bartenderTip: null,
    presentationTip: null,
    mocktailSafe: false,
    credit: null,
    creatorPublicId: null,
    basedOn: null,
    instructionsLocale: "en",
    foodPairings: [],
    ...extra,
  };
}

function drink(detail: RecipeDetail | null | undefined, extra: Partial<PartyPlanDrinkInput> = {}) {
  return {
    recipeId: detail?.id ?? "missing",
    servingsOverride: null,
    dilutionLevel: "none" as const,
    customDilutionPercent: null,
    detail,
    ...extra,
  };
}

function sheet(drinks: PartyPlanDrinkInput[], extra: Partial<PlanSheetInput> = {}) {
  return planDrinkBatches({
    guestCount: 20,
    drinksPerGuest: 3,
    unit: "ml",
    drinks,
    mocktailsOnly: false,
    locale: "en",
    ...extra,
  });
}

const negroni = recipe("Negroni", [
  ingredient({ ingredientId: "gin", amountValue: 30, amountUnit: "ml" }),
  ingredient({ ingredientId: "campari", amountValue: 30, amountUnit: "ml", category: "liqueur" }),
  ingredient({
    ingredientId: "vermouth",
    amountValue: 30,
    amountUnit: "ml",
    category: "wine_beer",
  }),
  ingredient({
    ingredientId: "ice",
    amountValue: null,
    amountUnit: null,
    isStaple: true,
    measure: "cubes",
  }),
]);
const daiquiri = recipe("Daiquiri", [
  ingredient({ ingredientId: "rum", amountValue: 60, amountUnit: "ml" }),
  ingredient({ ingredientId: "lime", amountValue: 25, amountUnit: "ml", category: "citrus" }),
]);
const gimlet = recipe("Gimlet", [
  ingredient({ ingredientId: "gin", amountValue: 50, amountUnit: "ml" }),
  ingredient({ ingredientId: "lime", amountValue: 20, amountUnit: "ml", category: "citrus" }),
]);

describe("splitServings (AC-5)", () => {
  it("gives the remainder one each to the earliest drinks", () => {
    expect(splitServings(61, 3)).toEqual([21, 20, 20]);
    expect(splitServings(1, 3)).toEqual([1, 0, 0]);
    expect(splitServings(60, 3)).toEqual([20, 20, 20]);
  });

  it("returns nothing for no drinks", () => {
    expect(splitServings(10, 0)).toEqual([]);
  });
});

describe("planDrinkBatches", () => {
  it("splits the planned total evenly and reports planned and actual (AC-5)", () => {
    const result = sheet([drink(negroni), drink(daiquiri), drink(gimlet)]);
    expect(result.plannedTotal).toBe(60);
    expect(result.actualTotal).toBe(60);
    expect(result.drinks.map((d) => d.servings)).toEqual([20, 20, 20]);
  });

  it("keeps an override without rebalancing the others (AC-5)", () => {
    const result = sheet(
      [drink(negroni), drink(daiquiri, { servingsOverride: 40 }), drink(gimlet)],
      { guestCount: 61, drinksPerGuest: 1 },
    );
    expect(result.drinks.map((d) => d.servings)).toEqual([21, 40, 20]);
    expect(result.drinks[1]?.evenShare).toBe(20);
    expect(result.plannedTotal).toBe(61);
    expect(result.actualTotal).toBe(81);
  });

  it("marks zero servings drinks and leaves them unbatched (AC-7)", () => {
    const result = sheet([drink(negroni), drink(daiquiri), drink(gimlet)], {
      guestCount: 1,
      drinksPerGuest: 1,
    });
    expect(result.drinks.map((d) => d.state)).toEqual(["ok", "zero_servings", "zero_servings"]);
    expect(result.drinks[1]?.batch).toBeNull();
  });

  it("marks a drink over 500 servings and blocks sending (AC-7)", () => {
    const result = sheet([drink(negroni)], { guestCount: 200, drinksPerGuest: 10 });
    expect(result.drinks[0]?.state).toBe("over_cap");
    expect(result.drinks[0]?.servings).toBe(2000);
    expect(canSendPlan(result)).toBe(false);
    expect(mergePartyList(result.drinks)).toEqual([]);
  });

  it("leaves unavailable and loading drinks out of the split (AC-13)", () => {
    const result = sheet([drink(null), drink(undefined, { recipeId: "loading" }), drink(negroni)]);
    expect(result.drinks.map((d) => d.state)).toEqual(["unavailable", "loading", "ok"]);
    expect(result.drinks[2]?.servings).toBe(60);
  });

  it("hides non mocktail safe drinks in mocktails only mode (AC-12)", () => {
    const virgin = recipe(
      "Virgin",
      [ingredient({ ingredientId: "lime", amountValue: 30, amountUnit: "ml", category: "citrus" })],
      { mocktailSafe: true },
    );
    const result = sheet([drink(negroni), drink(virgin)], { mocktailsOnly: true });
    expect(result.drinks.map((d) => d.state)).toEqual(["mocktail_hidden", "ok"]);
    expect(result.drinks[1]?.servings).toBe(60);
    expect(mergePartyList(result.drinks).map((l) => l.ingredientId)).toEqual(["lime"]);
  });

  it("uses the method default dilution when none is saved (AC-6)", () => {
    const stirred = recipe("Stirred", negroni.ingredients, { method: "stir" });
    const result = sheet([drink(stirred, { dilutionLevel: null })]);
    expect(result.drinks[0]?.dilutionLevel).toBe("20");
    expect(result.drinks[0]?.batch?.waterLine).not.toBeNull();
  });

  it("passes the default part size for part recipes (AC-6)", () => {
    const parts = recipe("Parts", [
      ingredient({ ingredientId: "gin", amountValue: 2, amountUnit: "part" }),
    ]);
    const result = sheet([drink(parts)], { guestCount: 10, drinksPerGuest: 1 });
    expect(result.drinks[0]?.batch?.lines[0]?.amountMl).toBe(600);
  });
});

function naSwap(id: string): RecipeIngredientDetail["naSwaps"][number] {
  return {
    substituteIngredientId: id,
    name: id,
    ratio: 1,
    note: null,
    category: "other",
    allergens: [],
  };
}

// Spec 0097: every alcoholic line has a swap, ranked na-gin first then na-gin-2.
const mocktailNegroni = recipe("Negroni", [
  ingredient({
    ingredientId: "gin",
    amountValue: 30,
    amountUnit: "ml",
    sortOrder: 1,
    swaps: [],
    naSwaps: [naSwap("na-gin"), naSwap("na-gin-2")],
  }),
  ingredient({
    ingredientId: "campari",
    amountValue: 30,
    amountUnit: "ml",
    category: "liqueur",
    sortOrder: 2,
    swaps: [],
    naSwaps: [naSwap("na-bitter")],
  }),
  ingredient({
    ingredientId: "lime",
    amountValue: 10,
    amountUnit: "ml",
    category: "citrus",
    sortOrder: 3,
  }),
]);

describe("planDrinkBatches with mocktail drinks (spec 0097)", () => {
  it("batches and merges the rank 1 swaps for a mocktail drink (AC-13)", () => {
    const result = sheet([drink(mocktailNegroni, { asMocktail: true })]);
    const planned = result.drinks[0];
    expect(planned?.state).toBe("ok");
    expect(planned?.asMocktail).toBe(true);
    expect(planned?.lines?.map((l) => l.ingredientId)).toEqual(["na-gin", "na-bitter", "lime"]);
    expect(planned?.batch?.lines.map((l) => l.ingredientId)).toEqual(
      expect.arrayContaining(["na-gin", "na-bitter", "lime"]),
    );
    const merged = mergePartyList(result.drinks);
    expect(merged.map((l) => l.ingredientId).sort()).toEqual(["lime", "na-bitter", "na-gin"]);
    // No alcoholic ingredient reaches the list, and swaps are not bottled.
    expect(merged.every((l) => l.bottles === null)).toBe(true);
  });

  it("uses the original lines when the switch is off (AC-13)", () => {
    const result = sheet([drink(mocktailNegroni)]);
    expect(result.drinks[0]?.asMocktail).toBe(false);
    expect(result.drinks[0]?.lines?.map((l) => l.ingredientId)).toEqual(["gin", "campari", "lime"]);
  });

  it("leaves a lost mocktail out of the split and the list (AC-14)", () => {
    // negroni has no swaps at all, so it has no full mocktail version.
    const result = sheet([drink(negroni, { asMocktail: true }), drink(daiquiri)]);
    expect(result.drinks.map((d) => d.state)).toEqual(["mocktail_lost", "ok"]);
    expect(result.drinks[0]?.servings).toBeNull();
    expect(result.drinks[0]?.lines).toBeNull();
    expect(result.drinks[1]?.servings).toBe(60);
    expect(
      mergePartyList(result.drinks)
        .map((l) => l.ingredientId)
        .sort(),
    ).toEqual(["lime", "rum"]);
  });

  it("shows mocktail_hidden over mocktail_lost in mocktails only mode (AC-2)", () => {
    const result = sheet([drink(negroni, { asMocktail: true })], { mocktailsOnly: true });
    expect(result.drinks[0]?.state).toBe("mocktail_hidden");
  });

  it("hides a mocktail drink that is not mocktail safe in mocktails only mode (AC-2)", () => {
    const result = sheet([drink(mocktailNegroni, { asMocktail: true })], { mocktailsOnly: true });
    expect(result.drinks[0]?.state).toBe("mocktail_hidden");
  });
});

describe("mergePartyList (AC-8)", () => {
  it("merges by ingredient and names each drink, staples left out", () => {
    const lines = mergePartyList(sheet([drink(negroni), drink(daiquiri), drink(gimlet)]).drinks);
    const gin = lines.find((l) => l.ingredientId === "gin");
    expect(gin?.amountMl).toBe(20 * 30 + 20 * 50);
    expect(gin?.drinkNames).toEqual(["Negroni", "Gimlet"]);
    expect(gin?.bottleMl).toBe(750);
    expect(gin?.bottles).toBe(3);
    expect(lines.some((l) => l.ingredientId === "ice")).toBe(false);
  });

  it("shows citrus as a volume with no bottles", () => {
    const lines = mergePartyList(sheet([drink(daiquiri), drink(gimlet)]).drinks);
    const lime = lines.find((l) => l.ingredientId === "lime");
    expect(lime?.amountMl).toBe(30 * 25 + 30 * 20);
    expect(lime?.bottleMl).toBeNull();
    expect(lime?.bottles).toBeNull();
  });

  it("treats an unclassified ingredient as volume, not bottles", () => {
    const mystery = recipe("Mystery", [
      ingredient({ ingredientId: "x", amountValue: 30, amountUnit: "ml", category: null }),
    ]);
    const line = mergePartyList(sheet([drink(mystery)]).drinks)[0];
    expect(line?.amountMl).toBe(1800);
    expect(line?.bottles).toBeNull();
  });

  it("counts a range at its high end", () => {
    const ranged = recipe("Ranged", [
      ingredient({ ingredientId: "gin", amountValue: 2, amountMaxValue: 3, amountUnit: "oz" }),
    ]);
    const line = mergePartyList(
      sheet([drink(ranged)], { guestCount: 1, drinksPerGuest: 1 }).drinks,
    )[0];
    expect(line?.amountMl).toBeCloseTo(3 * 29.5735);
  });

  it("makes exactly one bottle from 3 × 250 ml", () => {
    const big = recipe("Big", [
      ingredient({ ingredientId: "gin", amountValue: 250, amountUnit: "ml" }),
    ]);
    const line = mergePartyList(
      sheet([drink(big)], { guestCount: 3, drinksPerGuest: 1 }).drinks,
    )[0];
    expect(line?.bottles).toBe(1);
  });

  it("sums dashes as a count and never adds volume or bottles", () => {
    const sazerac = recipe("Sazerac", [
      ingredient({ ingredientId: "absinthe", amountValue: 1, amountUnit: "dash" }),
      ingredient({
        ingredientId: "bitters",
        amountValue: 3,
        amountUnit: "dash",
        category: "other",
      }),
    ]);
    const old = recipe("Old", [
      ingredient({
        ingredientId: "bitters",
        amountValue: 2,
        amountUnit: "dash",
        category: "other",
      }),
    ]);
    const lines = mergePartyList(sheet([drink(sazerac), drink(old)]).drinks);
    const absinthe = lines.find((l) => l.ingredientId === "absinthe");
    expect(absinthe?.amountMl).toBeNull();
    expect(absinthe?.bottles).toBeNull();
    expect(absinthe?.counts).toEqual([{ unit: "dash", value: 30 }]);
    expect(lines.find((l) => l.ingredientId === "bitters")?.counts).toEqual([
      { unit: "dash", value: 30 * 3 + 30 * 2 },
    ]);
  });

  it("shows as needed for unscaled only lines, and + as needed beside a total", () => {
    const garnished = recipe("Garnished", [
      ingredient({
        ingredientId: "mint",
        amountValue: null,
        amountUnit: null,
        measure: "sprig",
        category: "other",
      }),
      ingredient({
        ingredientId: "lime",
        amountValue: null,
        amountUnit: null,
        measure: "wedge",
        category: "citrus",
      }),
    ]);
    const lines = mergePartyList(sheet([drink(daiquiri), drink(garnished)]).drinks);
    const mint = lines.find((l) => l.ingredientId === "mint");
    const lime = lines.find((l) => l.ingredientId === "lime");
    expect(mint && isAsNeededOnly(mint)).toBe(true);
    expect(mint?.asNeeded).toBe(true);
    expect(lime?.amountMl).toBe(30 * 25);
    expect(lime?.asNeeded).toBe(true);
    expect(lime && isAsNeededOnly(lime)).toBe(false);
  });

  it("shows both a volume and a count for one ingredient", () => {
    const a = recipe("A", [
      ingredient({ ingredientId: "soda", amountValue: 30, amountUnit: "ml", category: "other" }),
    ]);
    const b = recipe("B", [
      ingredient({ ingredientId: "soda", amountValue: 1, amountUnit: "each", category: "other" }),
    ]);
    const line = mergePartyList(
      sheet([drink(a), drink(b)], { guestCount: 2, drinksPerGuest: 1 }).drinks,
    )[0];
    expect(line?.amountMl).toBe(30);
    expect(line?.counts).toEqual([{ unit: "each", value: 1 }]);
  });

  it("sums an ingredient listed twice in one drink and names the drink once", () => {
    const twice = recipe("Twice", [
      ingredient({ ingredientId: "gin", amountValue: 30, amountUnit: "ml" }),
      ingredient({ ingredientId: "gin", amountValue: 15, amountUnit: "ml" }),
    ]);
    const line = mergePartyList(
      sheet([drink(twice)], { guestCount: 10, drinksPerGuest: 1 }).drinks,
    )[0];
    expect(line?.amountMl).toBe(450);
    expect(line?.drinkNames).toEqual(["Twice"]);
  });

  it("leaves the dilution water line out", () => {
    const stirred = recipe("Stirred", negroni.ingredients, { method: "stir" });
    const lines = mergePartyList(sheet([drink(stirred, { dilutionLevel: null })]).drinks);
    expect(lines.map((l) => l.ingredientId)).toEqual(["gin", "campari", "vermouth"]);
  });
});

describe("reconcileTicks (AC-9)", () => {
  const lines = mergePartyList(sheet([drink(negroni)]).drinks);

  it("starts pantry lines unticked and others ticked", () => {
    const ticks = reconcileTicks(new Map(), lines, new Set(["gin"]));
    expect(ticks.get("gin")).toBe(false);
    expect(ticks.get("campari")).toBe(true);
  });

  it("keeps a user's tick across changes, defaults only new lines", () => {
    const ticks = reconcileTicks(new Map([["campari", false]]), lines, new Set());
    expect(ticks.get("campari")).toBe(false);
    expect(ticks.get("gin")).toBe(true);
  });
});

describe("toSendItems (AC-10)", () => {
  it("sends ticked lines with unrounded ml, plan unit, bottle size, counts, and nulls for as needed", () => {
    const garnished = recipe("G", [
      ingredient({
        ingredientId: "mint",
        amountValue: null,
        amountUnit: null,
        measure: "sprig",
        category: "other",
      }),
      ingredient({
        ingredientId: "bitters",
        amountValue: 2,
        amountUnit: "dash",
        category: "other",
      }),
    ]);
    const lines = mergePartyList(sheet([drink(negroni), drink(garnished)]).drinks);
    const ticks = new Map(lines.map((l) => [l.ingredientId, l.ingredientId !== "campari"]));
    const items = toSendItems(lines, ticks, "oz");
    expect(items.map((i) => i.ingredient_id)).toEqual(["gin", "vermouth", "mint", "bitters"]);
    expect(items[0]).toEqual({
      ingredient_id: "gin",
      amount_ml: 900,
      amount_unit: "oz",
      bottle_ml: 750,
      count: null,
      count_unit: null,
    });
    expect(items[2]).toEqual({
      ingredient_id: "mint",
      amount_ml: null,
      amount_unit: null,
      bottle_ml: null,
      count: null,
      count_unit: null,
    });
    expect(items[3]?.count).toBe(60);
    expect(items[3]?.count_unit).toBe("dash");
  });
});

describe("bottleCount", () => {
  it("ignores float noise and rounds up otherwise", () => {
    expect(bottleCount(750.0000001, 750)).toBe(1);
    expect(bottleCount(751, 750)).toBe(2);
  });
});

describe("quantityParts (AC-11)", () => {
  const empty = { amountMl: null, amountUnit: null, bottleMl: null, count: null, countUnit: null };

  it("is empty for a row with no quantity", () => {
    expect(quantityParts(empty, "en")).toEqual([]);
  });

  it("formats bottles in ml, volumes in their unit, and counts", () => {
    expect(
      quantityParts({ ...empty, amountMl: 1600, amountUnit: "oz", bottleMl: 750 }, "en"),
    ).toEqual([{ kind: "bottles", bottles: 3, bottleMl: 750 }]);
    expect(quantityParts({ ...empty, amountMl: 1500, amountUnit: "ml" }, "en")).toEqual([
      { kind: "volume", text: "1,500 ml" },
    ]);
    expect(quantityParts({ ...empty, count: 120, countUnit: "dash" }, "en")).toEqual([
      { kind: "count", value: 120, unit: "dash" },
    ]);
  });
});

describe("plan field validation (AC-1)", () => {
  it("trims names and enforces 1 to 80 characters", () => {
    expect(validatePlanName("  Party  ")).toBe("Party");
    expect(validatePlanName("   ")).toBeNull();
    expect(validatePlanName("x".repeat(81))).toBeNull();
  });

  it("accepts whole numbers in range only", () => {
    expect(parsePlanInteger("10", 1, 200)).toBe(10);
    expect(parsePlanInteger("0", 1, 200)).toBeNull();
    expect(parsePlanInteger("201", 1, 200)).toBeNull();
    expect(parsePlanInteger("2.5", 1, 10)).toBeNull();
    expect(parsePlanInteger("", 1, 10)).toBeNull();
  });
});

describe("party date (AC-1)", () => {
  it("parses an optional yyyy-mm-dd day and rejects anything else", () => {
    expect(parsePartyDateInput("")).toBeNull();
    expect(parsePartyDateInput("  ")).toBeNull();
    expect(parsePartyDateInput("2026-12-31")).toBe("2026-12-31");
    expect(parsePartyDateInput(" 2028-02-29 ")).toBe("2028-02-29");
    expect(parsePartyDateInput("2026-02-29")).toBe("invalid");
    expect(parsePartyDateInput("2026-13-01")).toBe("invalid");
    expect(parsePartyDateInput("12/31/2026")).toBe("invalid");
  });

  it("formats the day in UTC so it never shifts", () => {
    expect(formatPartyDate("2026-12-31", "en")).toBe("Dec 31, 2026");
    expect(formatPartyDate("not a date", "en")).toBe("not a date");
  });
});
