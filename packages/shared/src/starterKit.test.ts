import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import {
  buildStarterKit,
  clampStarterKitSize,
  fetchStarterKitCatalog,
  parseStarterKitCatalog,
  parseStarterKitSize,
  splitStarterKitPreview,
  STARTER_KIT_MAX_SIZE,
  type StarterKit,
  type StarterKitCatalog,
  type StarterKitIngredient,
  type StarterKitRecipe,
} from "./starterKit";

// --- fixtures ---------------------------------------------------------------

/** Spec 0106: the existing fixtures carry an unset tier; nothing else changes. */
const withTier = (
  ingredient: Omit<StarterKitIngredient, "priceTier">,
  priceTier: StarterKitIngredient["priceTier"] = null,
): StarterKitIngredient => ({ ...ingredient, priceTier });

const recipe = (
  id: string,
  ingredientIds: readonly string[],
  fameScore: number | null = null,
  name = id,
): StarterKitRecipe => ({ id, name, baseName: name, fameScore, ingredientIds });

const catalogOf = (
  recipes: readonly StarterKitRecipe[],
  names: Readonly<Record<string, string>> = {},
): StarterKitCatalog => {
  const ids = [...new Set(recipes.flatMap((r) => r.ingredientIds))];
  return {
    recipes,
    ingredients: ids.map((id) =>
      withTier({ id, name: names[id] ?? id, baseName: names[id] ?? id }),
    ),
  };
};

const build = (catalog: StarterKitCatalog, pantry: readonly string[] = []): StarterKit =>
  buildStarterKit({ catalog, pantryIngredientIds: pantry, locale: "en" });

const picks = (kit: StarterKit): readonly string[] => kit.rows.map((row) => row.ingredientId);

// A small bar catalog: gin is in the most single bottle drinks.
const barCatalog = catalogOf([
  recipe("gin-tonic", ["gin"], 50),
  recipe("gimlet", ["gin"], 40),
  recipe("martini", ["gin", "vermouth"], 90),
  recipe("negroni", ["gin", "vermouth", "campari"], 80),
  recipe("daiquiri", ["rum"], 70),
  recipe("mojito", ["rum"], 60),
  recipe("margarita", ["tequila", "triple-sec"], 85),
  recipe("screwdriver", ["vodka"], 10),
]);

// --- buildStarterKit ----------------------------------------------------------

describe("buildStarterKit (spec 0077)", () => {
  it("picks the bottle that completes the most drinks first, with running totals (AC-5, AC-7)", () => {
    const kit = build(barCatalog);

    expect(kit.baselineCount).toBe(0);
    expect(kit.totalCount).toBe(8);
    expect(kit.ownedCount).toBe(0);
    expect(kit.complete).toBe(false);
    // gin (2) and rum (2) tie on count; rum's fame sum 130 beats gin's 90.
    expect(kit.rows[0]).toMatchObject({
      rank: 1,
      ingredientId: "rum",
      addedCount: 2,
      runningTotal: 2,
    });
    expect(kit.rows[1]).toMatchObject({
      rank: 2,
      ingredientId: "gin",
      addedCount: 2,
      runningTotal: 4,
    });
    expect(kit.rows[2]).toMatchObject({ ingredientId: "vermouth", addedCount: 1, runningTotal: 5 });
    expect(kit.rows.every((row, i) => row.rank === i + 1)).toBe(true);
    const totals = kit.rows.map((row) => row.runningTotal);
    expect(totals).toEqual([...totals].sort((a, b) => a - b));
    expect(totals.at(-1)).toBeLessThanOrEqual(kit.totalCount);
  });

  it("starts from the pantry and shifts when the pantry changes (AC-10)", () => {
    const before = build(barCatalog);
    const after = build(barCatalog, [before.rows[0]!.ingredientId]);

    expect(after.baselineCount).toBe(2);
    expect(after.ownedCount).toBe(1);
    expect(after.rows[0]!.ingredientId).toBe(before.rows[1]!.ingredientId);
    expect(picks(after)).not.toContain("rum");
  });

  it("ignores pantry ids outside the catalog (AC-4)", () => {
    const kit = build(barCatalog, ["lime-juice", "whisky", "gin"]);
    expect(kit.ownedCount).toBe(1);
    expect(kit.baselineCount).toBe(2);
  });

  it("never repeats a row or suggests a pantry item", () => {
    const pantry = ["vodka", "campari"];
    const kit = build(barCatalog, pantry);
    const ids = picks(kit);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.some((id) => pantry.includes(id))).toBe(false);
  });

  it("counts a gin and lime recipe after gin alone, since the catalog holds only alcoholic lines (AC-2)", () => {
    // The bar RPC already dropped lime juice; the mocktail RPC keeps every line.
    const bar = build(catalogOf([recipe("gimlet", ["gin"])]));
    expect(bar.rows[0]).toMatchObject({ ingredientId: "gin", addedCount: 1 });

    const mocktail = build(catalogOf([recipe("lemonade", ["lemon", "sugar"])]));
    expect(mocktail.rows[0]).toMatchObject({ addedCount: 0, closerCount: 1 });
    expect(mocktail.rows[1]).toMatchObject({ addedCount: 1, runningTotal: 1 });
  });

  it("breaks count ties by fame sum (null as 0), then name, then id (AC-5)", () => {
    const fame = build(
      catalogOf([recipe("a", ["x"], 5), recipe("b", ["y"], null), recipe("c", ["y"], 6)]),
    );
    // y completes 2, x completes 1.
    expect(picks(fame).slice(0, 2)).toEqual(["y", "x"]);

    const byFame = build(catalogOf([recipe("a", ["x"], null), recipe("b", ["y"], 1)]));
    expect(picks(byFame)).toEqual(["y", "x"]);

    const byName = build(
      catalogOf([recipe("a", ["id-1"]), recipe("b", ["id-2"])], {
        "id-1": "Zubrowka",
        "id-2": "Aperol",
      }),
    );
    expect(picks(byName)).toEqual(["id-2", "id-1"]);

    const byId = build(
      catalogOf([recipe("a", ["id-b"]), recipe("b", ["id-a"])], { "id-a": "Same", "id-b": "Same" }),
    );
    expect(picks(byId)).toEqual(["id-a", "id-b"]);
  });

  it("uses the locale's collation for name ties (AC-5)", () => {
    const catalog = catalogOf([recipe("a", ["e"]), recipe("b", ["z"])], {
      e: "éclair",
      z: "zeste",
    });
    expect(picks(buildStarterKit({ catalog, pantryIngredientIds: [], locale: "fr" }))).toEqual([
      "e",
      "z",
    ]);
  });

  it("picks by appearance count when nothing completes alone, then alternates (AC-6)", () => {
    const kit = build(
      catalogOf([
        recipe("r1", ["a", "b"], 1),
        recipe("r2", ["a", "c"], 1),
        recipe("r3", ["d", "e"], 100),
      ]),
    );
    // a appears in 2 open recipes; nothing completes on its own.
    expect(kit.rows[0]).toMatchObject({
      ingredientId: "a",
      addedCount: 0,
      closerCount: 2,
      runningTotal: 0,
    });
    expect(kit.rows[0]!.completedRecipes).toEqual([]);
    // Then b (or c) completes one drink: closerCount is null on a positive row.
    expect(kit.rows[1]).toMatchObject({ addedCount: 1, closerCount: null });
  });

  it("ends early once every recipe is makeable (AC-6)", () => {
    const kit = build(catalogOf([recipe("r1", ["a"]), recipe("r2", ["b"])]));
    expect(kit.rows).toHaveLength(2);
    expect(kit.rows.at(-1)!.runningTotal).toBe(kit.totalCount);
  });

  it("computes at most 12 rows (AC-9)", () => {
    const many = catalogOf(Array.from({ length: 20 }, (_, i) => recipe(`r${i}`, [`i${i}`])));
    expect(build(many).rows).toHaveLength(STARTER_KIT_MAX_SIZE);
  });

  it("is deterministic for the same input", () => {
    expect(build(barCatalog, ["vodka"])).toEqual(build(barCatalog, ["vodka"]));
  });

  it("marks the kit complete when the pantry already makes everything (AC-12)", () => {
    const kit = build(catalogOf([recipe("r1", ["a"])]), ["a"]);
    expect(kit).toMatchObject({ complete: true, baselineCount: 1, totalCount: 1, rows: [] });
  });

  it("marks an empty catalog complete with a total of 0 (AC-12)", () => {
    expect(build({ recipes: [], ingredients: [] })).toEqual({
      ownedCount: 0,
      baselineCount: 0,
      totalCount: 0,
      complete: true,
      rows: [],
      // Spec 0106 AC-12: the complete state ends as allCovered.
      stoppedBy: "allCovered",
    });
  });

  it("sorts completed drinks by fame with nulls last, then name, then id (AC-8)", () => {
    const kit = build(
      catalogOf([
        recipe("r-null", ["gin"], null, "Alpha"),
        recipe("r-low", ["gin"], 1, "Bravo"),
        recipe("r-high", ["gin"], 9, "Charlie"),
        recipe("r-b", ["gin"], 5, "Delta"),
        recipe("r-a", ["gin"], 5, "Delta"),
      ]),
    );
    expect(kit.rows[0]!.completedRecipes.map((r) => r.id)).toEqual([
      "r-high",
      "r-a",
      "r-b",
      "r-low",
      "r-null",
    ]);
    expect(splitStarterKitPreview(kit.rows[0]!)).toEqual({
      shown: kit.rows[0]!.completedRecipes.slice(0, 3),
      remaining: 2,
    });
  });

  it("takes an optional count for the public page split (spec 0095 AC-4)", () => {
    const many = build(
      catalogOf(
        Array.from({ length: 20 }, (_, index) =>
          recipe(`r-${String(index).padStart(2, "0")}`, ["gin"], 20 - index),
        ),
      ),
    );
    const row = many.rows[0]!;
    expect(splitStarterKitPreview(row, 6)).toEqual({
      shown: row.completedRecipes.slice(0, 6),
      remaining: 14,
    });

    const six = build(
      catalogOf(Array.from({ length: 6 }, (_, index) => recipe(`s-${index}`, ["gin"], index))),
    );
    expect(splitStarterKitPreview(six.rows[0]!, 6)).toEqual({
      shown: six.rows[0]!.completedRecipes,
      remaining: 0,
    });
  });
});

// --- parseStarterKitSize ------------------------------------------------------

describe("parseStarterKitSize (spec 0077 AC-9)", () => {
  it.each([
    ["3", 3],
    ["12", 12],
    ["07", 7],
  ])("accepts %s", (value, expected) => {
    expect(parseStarterKitSize(value)).toBe(expected);
  });

  it.each([undefined, null, "", "abc", "2", "13", "6.5", "1e1", " 7", "7 ", "-4"])(
    "falls back to 6 for %s",
    (value) => {
      expect(parseStarterKitSize(value)).toBe(6);
    },
  );

  it("falls back to 6 for a repeated param", () => {
    expect(parseStarterKitSize(["4", "5"])).toBe(6);
  });

  it("clamps stepper values", () => {
    expect(clampStarterKitSize(2)).toBe(3);
    expect(clampStarterKitSize(13)).toBe(12);
    expect(clampStarterKitSize(8)).toBe(8);
  });

  it("gives every size the same leading rows", () => {
    const many = catalogOf(Array.from({ length: 20 }, (_, i) => recipe(`r${i}`, [`i${i}`], i)));
    const rows = build(many).rows;
    expect(rows.slice(0, 3)).toEqual(rows.slice(0, 6).slice(0, 3));
    expect(rows.slice(0, 6)).toEqual(rows.slice(0, 12).slice(0, 6));
  });
});

// --- parsing and fetching ---------------------------------------------------

describe("parseStarterKitCatalog (spec 0077)", () => {
  it("camelCases and dedupes ingredient ids", () => {
    expect(
      parseStarterKitCatalog({
        recipes: [
          {
            id: "r",
            name: "Gimlet",
            base_name: "Gimlet",
            fame_score: 3,
            ingredient_ids: ["g", "g"],
          },
        ],
        ingredients: [{ id: "g", name: "Ginebra", base_name: "Gin" }],
      }),
    ).toEqual({
      recipes: [
        { id: "r", name: "Gimlet", baseName: "Gimlet", fameScore: 3, ingredientIds: ["g"] },
      ],
      ingredients: [{ id: "g", name: "Ginebra", baseName: "Gin", priceTier: null }],
    });
  });

  it("drops malformed entries and recipes naming unknown ingredients", () => {
    const parsed = parseStarterKitCatalog({
      recipes: [
        { id: "ok", name: "A", base_name: "A", fame_score: null, ingredient_ids: ["g"] },
        { id: "bad-fame", name: "B", base_name: "B", fame_score: "9", ingredient_ids: ["g"] },
        { id: "no-lines", name: "C", base_name: "C", fame_score: null, ingredient_ids: [] },
        { id: "unknown", name: "D", base_name: "D", fame_score: null, ingredient_ids: ["x"] },
        "junk",
      ],
      ingredients: [{ id: "g", name: "Gin", base_name: "Gin" }, { id: 5 }, null],
    });
    expect(parsed.recipes.map((r) => r.id)).toEqual(["ok"]);
    expect(parsed.ingredients.map((i) => i.id)).toEqual(["g"]);
  });

  it("returns an empty catalog for a non object", () => {
    expect(parseStarterKitCatalog(null)).toEqual({ recipes: [], ingredients: [] });
    expect(parseStarterKitCatalog([])).toEqual({ recipes: [], ingredients: [] });
  });
});

describe("fetchStarterKitCatalog (spec 0077)", () => {
  const clientWith = (result: { data: unknown; error: unknown }) => {
    const rpc = vi.fn(() => Promise.resolve(result));
    const client = { rpc } as unknown as SupabaseClient<Database>;
    return { client, rpc };
  };

  it("omits mocktails_only when false", async () => {
    const { client, rpc } = clientWith({ data: { recipes: [], ingredients: [] }, error: null });
    await fetchStarterKitCatalog(client, { locale: "es" });
    expect(rpc).toHaveBeenCalledWith("starter_kit_catalog", { locale: "es" });
  });

  it("sends mocktails_only when true", async () => {
    const { client, rpc } = clientWith({ data: { recipes: [], ingredients: [] }, error: null });
    await fetchStarterKitCatalog(client, { mocktailsOnly: true });
    expect(rpc).toHaveBeenCalledWith("starter_kit_catalog", { locale: "en", mocktails_only: true });
  });

  it("throws the Supabase error", async () => {
    const error = { code: "28000", message: "no active session" };
    const { client } = clientWith({ data: null, error });
    await expect(fetchStarterKitCatalog(client)).rejects.toBe(error);
  });
});
