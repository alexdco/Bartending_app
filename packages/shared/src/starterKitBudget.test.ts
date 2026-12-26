import { describe, expect, it } from "vitest";
import type { PriceTier } from "./priceTier";
import {
  buildStarterKit,
  STARTER_KIT_MAX_SIZE,
  type StarterKit,
  type StarterKitCatalog,
  type StarterKitRecipe,
} from "./starterKit";
import type { StarterKitBudget } from "./priceTier";
import { regressionCatalog } from "./starterKitFixture.testdata";
import anySnapshot from "./starterKitAnyRegression.snapshot.json";

// --- fixtures ---------------------------------------------------------------

const recipe = (
  id: string,
  ingredientIds: readonly string[],
  fameScore: number | null = null,
): StarterKitRecipe => ({ id, name: id, baseName: id, fameScore, ingredientIds });

/** Builds a catalog from recipes and a tier per ingredient id (missing means unpriced). */
const catalogOf = (
  recipes: readonly StarterKitRecipe[],
  tiers: Readonly<Record<string, PriceTier | null>>,
): StarterKitCatalog => {
  const ids = [...new Set(recipes.flatMap((r) => r.ingredientIds))];
  return {
    recipes,
    ingredients: ids.map((id) => ({ id, name: id, baseName: id, priceTier: tiers[id] ?? null })),
  };
};

const build = (
  catalog: StarterKitCatalog,
  budget?: StarterKitBudget,
  pantry: readonly string[] = [],
): StarterKit => buildStarterKit({ catalog, pantryIngredientIds: pantry, locale: "en", budget });

const picks = (kit: StarterKit): readonly string[] => kit.rows.map((row) => row.ingredientId);

/** Drops the spec 0106 fields so an output compares with a spec 0077 one. */
const withoutBudgetFields = (kit: StarterKit) => ({
  ownedCount: kit.ownedCount,
  baselineCount: kit.baselineCount,
  totalCount: kit.totalCount,
  complete: kit.complete,
  rows: kit.rows.map((row) => ({
    rank: row.rank,
    ingredientId: row.ingredientId,
    name: row.name,
    addedCount: row.addedCount,
    runningTotal: row.runningTotal,
    closerCount: row.closerCount,
    completedRecipes: row.completedRecipes,
  })),
});

const TIERS: Readonly<Record<string, PriceTier | null>> = {
  vodka: "budget",
  rum: "budget",
  gin: "mid",
  vermouth: "mid",
  tequila: "mid",
  cognac: "premium",
  chartreuse: "premium",
  mystery: null,
};

const mixedCatalog = catalogOf(
  [
    recipe("screwdriver", ["vodka"], 10),
    recipe("daiquiri", ["rum"], 70),
    recipe("mojito", ["rum"], 60),
    recipe("martini", ["gin", "vermouth"], 90),
    recipe("margarita", ["tequila"], 85),
    recipe("sidecar", ["cognac"], 95),
    recipe("last-word", ["gin", "chartreuse"], 80),
    recipe("odd", ["mystery"], 99),
  ],
  TIERS,
);

// --- tests ------------------------------------------------------------------

describe("buildStarterKit budget cap (spec 0106)", () => {
  it("keeps only budget bottles under Budget only, with totals that match the Any baseline (AC-9)", () => {
    const any = build(mixedCatalog);
    const cheap = build(mixedCatalog, "budget");

    expect(picks(cheap)).toEqual(["rum", "vodka"]);
    expect(cheap.rows.every((row) => row.priceTier === "budget")).toBe(true);
    expect(cheap.baselineCount).toBe(any.baselineCount);
    expect(cheap.totalCount).toBe(any.totalCount);
    expect(cheap.rows.map((row) => row.runningTotal)).toEqual([2, 3]);
  });

  it("never shows a row above the cap or without a tier (invariant)", () => {
    const mid = build(mixedCatalog, "mid");
    expect(mid.rows.every((row) => row.priceTier === "budget" || row.priceTier === "mid")).toBe(
      true,
    );
    expect(picks(mid)).not.toContain("mystery");
    expect(picks(mid)).not.toContain("cognac");
  });

  it("can still pick an unpriced bottle under Any (AC-10)", () => {
    expect(picks(build(mixedCatalog))).toContain("mystery");
  });

  it("never picks a cheap bottle whose drinks all need a premium one (AC-9, reachable only)", () => {
    const catalog = catalogOf(
      [
        recipe("fancy-1", ["simple", "cognac"], 100),
        recipe("fancy-2", ["simple", "cognac"], 100),
        recipe("fancy-3", ["simple", "cognac"], 100),
        recipe("plain", ["vodka", "rum"], 1),
      ],
      { simple: "budget", cognac: "premium", vodka: "budget", rum: "budget" },
    );
    const kit = build(catalog, "budget");

    expect(picks(kit)).not.toContain("simple");
    // "Gets you closer to N drinks" counts reachable recipes only: just "plain".
    expect(kit.rows[0]).toMatchObject({ addedCount: 0, closerCount: 1 });
    expect(picks(kit)).toEqual(["rum", "vodka"]);
    expect(kit.stoppedBy).toBe("budget");
  });

  it("treats an owned premium bottle as covered, so its drinks stay reachable (AC-9)", () => {
    const catalog = catalogOf([recipe("sidecar", ["cognac", "triple-sec"], 50)], {
      cognac: "premium",
      "triple-sec": "budget",
    });
    const kit = build(catalog, "budget", ["cognac"]);
    expect(picks(kit)).toEqual(["triple-sec"]);
    expect(kit.stoppedBy).toBe("allCovered");
  });

  it("ends early with stoppedBy budget when every reachable drink is made (AC-12)", () => {
    const kit = build(mixedCatalog, "budget");
    expect(kit.rows.length).toBeLessThan(STARTER_KIT_MAX_SIZE);
    expect(kit.stoppedBy).toBe("budget");
  });

  it("gives 0 rows and stoppedBy budget when the pantry already makes every reachable drink (AC-12)", () => {
    const kit = build(mixedCatalog, "budget", ["vodka", "rum"]);
    expect(kit.rows).toEqual([]);
    expect(kit.complete).toBe(false);
    expect(kit.baselineCount).toBe(3);
    expect(kit.stoppedBy).toBe("budget");
  });

  it("gives allCovered for the complete state and for a kit that covers everything on row 12 (AC-12)", () => {
    const twelve = catalogOf(
      Array.from({ length: 12 }, (_, i) => recipe(`r${i}`, [`b${i}`], i)),
      Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`b${i}`, "budget" as const])),
    );
    const exact = build(twelve, "budget");
    expect(exact.rows).toHaveLength(12);
    expect(exact.stoppedBy).toBe("allCovered");

    const complete = build(
      twelve,
      "budget",
      twelve.ingredients.map((i) => i.id),
    );
    expect(complete.complete).toBe(true);
    expect(complete.stoppedBy).toBe("allCovered");
  });

  it("gives null when the list reaches 12 rows with drinks left (AC-12)", () => {
    const many = catalogOf(
      Array.from({ length: 20 }, (_, i) => recipe(`r${i}`, [`b${i}`], i)),
      {},
    );
    const kit = build(many);
    expect(kit.rows).toHaveLength(STARTER_KIT_MAX_SIZE);
    expect(kit.stoppedBy).toBeNull();
  });

  it("is a prefix per choice: the size never enters the build (AC-11)", () => {
    const first = build(mixedCatalog, "mid");
    const again = build(mixedCatalog, "mid");
    expect(again).toEqual(first);
  });

  it("switching back to Any restores the Any list (AC-11)", () => {
    const any = build(mixedCatalog);
    build(mixedCatalog, "budget");
    expect(build(mixedCatalog, "any")).toEqual(any);
  });
});

describe("buildStarterKit Any regression (spec 0106 AC-10)", () => {
  const catalog = regressionCatalog();

  it("matches the pre change output with an empty pantry", () => {
    const kit = buildStarterKit({ catalog, pantryIngredientIds: [], locale: "en" });
    expect(withoutBudgetFields(kit)).toEqual(anySnapshot.empty);
  });

  it("matches the pre change output with a seeded pantry, and with budget any passed", () => {
    const kit = buildStarterKit({
      catalog,
      pantryIngredientIds: ["i00", "i03", "i07"],
      locale: "en",
      budget: "any",
    });
    expect(withoutBudgetFields(kit)).toEqual(anySnapshot.seeded);
  });

  it("includes an unpriced bottle in the Any kit of this fixture", () => {
    const kit = buildStarterKit({ catalog, pantryIngredientIds: [], locale: "en" });
    expect(kit.rows.some((row) => row.priceTier === null)).toBe(true);
  });
});
