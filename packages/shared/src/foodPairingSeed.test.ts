import { describe, expect, it } from "vitest";
import {
  TRACER_FOODS,
  buildFoodListUpdateSql,
  buildFoodPairingSeedRollbackSql,
  buildFoodPairingSeedSql,
  countPairingSets,
  diffFoodLists,
  isEmptyDiff,
  removedFoodsInUse,
  summarizeCatalogForFoods,
  toLiveFoodList,
  validateFoodProposals,
  validateRecipePairingProposals,
  type PairingFoodSeedRow,
} from "./foodPairingSeed";

const names = (base: string) => ({
  es: `${base} es`,
  pt: `${base} pt`,
  fr: `${base} fr`,
  ru: `${base} ru`,
  hi: `${base} hi`,
  ja: `${base} ja`,
  ko: `${base} ko`,
  zh: `${base} zh`,
});

const entry = (
  id: string,
  name: string,
  food_group: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  name,
  food_group,
  names: names(name),
  reviewed: true,
  ...extra,
});

const errorsOf = (raw: unknown, requireReviewed = true): readonly string[] => {
  const result = validateFoodProposals(raw, { requireReviewed });
  return result.ok ? [] : result.errors;
};

describe("validateFoodProposals", () => {
  it("accepts a clean file, trims names, and numbers each group in group order", () => {
    const result = validateFoodProposals(
      [
        entry("brownie", " Brownie ", "dessert"),
        entry("olives", "Olives", "snack"),
        entry("brie", "Brie", "cheese"),
        entry("salted_nuts", "Salted nuts", "snack"),
      ],
      { requireReviewed: true },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.foods.map((f) => [f.id, f.foodGroup, f.sortOrder])).toEqual([
      ["olives", "snack", 1],
      ["salted_nuts", "snack", 2],
      ["brie", "cheese", 1],
      ["brownie", "dessert", 1],
    ]);
    expect(result.foods[3]?.name).toBe("Brownie");
  });

  it("rejects a food still marked reviewed false on apply, and allows it on propose", () => {
    const raw = [entry("olives", "Olives", "snack", { reviewed: false })];
    expect(errorsOf(raw)).toEqual([expect.stringContaining('"reviewed": false')]);
    expect(errorsOf(raw, false)).toEqual([]);
  });

  it.each(["Olives", "1olives", "o", "olive-oil", `o${"a".repeat(41)}`])(
    "rejects the id %j",
    (id) => {
      expect(errorsOf([entry(id, "Olives", "snack")])).toEqual([
        expect.stringContaining("id must match"),
      ]);
    },
  );

  it("rejects a repeated id and a repeated English name in another case", () => {
    const errors = errorsOf([
      entry("olives", "Olives", "snack"),
      entry("olives", "Green olives", "snack"),
      entry("brie", "Brie", "cheese"),
      entry("brie_2", "BRIE", "cheese"),
    ]);
    expect(errors).toEqual([
      'The id "olives" appears more than once.',
      'The English name "brie" appears more than once (ignoring case).',
    ]);
  });

  it("rejects a group outside the six", () => {
    expect(errorsOf([entry("olives", "Olives", "drinks")])).toEqual([
      expect.stringContaining("food_group must be one of"),
    ]);
  });

  it("rejects a missing ko name and a blank ja name", () => {
    const raw = [
      {
        ...entry("olives", "Olives", "snack"),
        names: { ...names("Olives"), ko: undefined, ja: "  " },
      },
    ];
    expect(errorsOf(raw)).toEqual([
      expect.stringContaining("the ja name is missing or blank"),
      expect.stringContaining("the ko name is missing or blank"),
    ]);
  });

  it("allows 60 characters and rejects 61, counting code points", () => {
    expect(errorsOf([{ ...entry("long", "a".repeat(60), "snack"), names: names("Long") }])).toEqual(
      [],
    );
    expect(errorsOf([{ ...entry("long", "a".repeat(61), "snack"), names: names("Long") }])).toEqual(
      [expect.stringContaining("English name is over 60")],
    );
    const hindi = {
      ...entry("long", "Long", "snack"),
      names: { ...names("Long"), hi: "मे".repeat(30) },
    };
    expect(errorsOf([hindi])).toEqual([]);
  });

  it("rejects a malformed entry and a non array file", () => {
    expect(errorsOf({})).toEqual(["The file must hold a JSON array."]);
    expect(errorsOf([{ id: "olives" }])).toEqual([expect.stringContaining("Entry 1: needs")]);
  });
});

describe("summarizeCatalogForFoods", () => {
  it("counts distinct live recipes per axis, style, and non staple ingredient", () => {
    const summary = summarizeCatalogForFoods({
      recipes: [
        { id: "r1", drink_style: "sour" },
        { id: "r2", drink_style: null },
        { id: "r3", drink_style: "sour" },
      ],
      tasteAxes: [
        { recipe_id: "r1", axis: "sour" },
        { recipe_id: "r1", axis: "sour" },
        { recipe_id: "r3", axis: "sour" },
        { recipe_id: "dead", axis: "sweet" },
        { recipe_id: null, axis: "bitter" },
      ],
      recipeIngredients: [
        { recipe_id: "r1", ingredient_id: "lime" },
        { recipe_id: "r3", ingredient_id: "lime" },
        { recipe_id: "r2", ingredient_id: "gin" },
        { recipe_id: "r1", ingredient_id: "ice" },
        { recipe_id: "dead", ingredient_id: "gin" },
      ],
      ingredients: [
        { id: "lime", name: "Lime juice", is_staple: false },
        { id: "gin", name: "Gin", is_staple: false },
        { id: "ice", name: "Ice", is_staple: true },
      ],
    });
    expect(summary).toEqual({
      liveRecipes: 3,
      axes: [{ value: "sour", recipes: 2 }],
      drinkStyles: [
        { value: "sour", recipes: 2 },
        { value: "unknown", recipes: 1 },
      ],
      topIngredients: [
        { value: "Lime juice", recipes: 2 },
        { value: "Gin", recipes: 1 },
      ],
    });
  });
});

const food = (
  id: string,
  name: string,
  foodGroup: PairingFoodSeedRow["foodGroup"],
  sortOrder: number,
  extraNames: Partial<Record<string, string>> = {},
): PairingFoodSeedRow => ({
  id,
  name,
  foodGroup,
  sortOrder,
  names: { ...names(name), ...extraNames },
});

describe("buildFoodPairingSeedSql", () => {
  it("clears pairings and foods in order, then inserts foods and translations", () => {
    const sql = buildFoodPairingSeedSql([food("o_brien", "O'Brien crisps", "snack", 1)]);
    const order = [
      "begin;",
      "set pairings_reviewed_at = null,\n    pairings_source = null",
      "delete from public.recipe_food_pairings;",
      "delete from public.pairing_foods;",
      "insert into public.pairing_foods",
      "insert into public.pairing_food_translations",
      "commit;",
    ].map((part) => sql.indexOf(part));
    expect(order.every((at, i) => at >= 0 && (i === 0 || at > (order[i - 1] ?? 0)))).toBe(true);
    expect(sql).toContain("('o_brien', 'O''Brien crisps', 'snack', 1)");
    expect(sql).toContain("('o_brien', 'zh', 'O''Brien crisps zh')");
  });

  it("rolls back to the three tracer foods with all 8 translations", () => {
    const sql = buildFoodPairingSeedRollbackSql();
    expect(TRACER_FOODS.map((f) => f.id)).toEqual([
      "salted_nuts",
      "aged_cheddar",
      "dark_chocolate",
    ]);
    expect(sql).toContain("('dark_chocolate', 'ja', 'ダークチョコレート')");
    expect(sql.match(/^ {2}\('[a-z_]+', '[a-z]{2}', /gm)).toHaveLength(24);
  });
});

describe("--update", () => {
  const live = [
    food("olives", "Olives", "snack", 1),
    food("salted_nuts", "Salted nuts", "snack", 2),
    food("brie", "Brie", "cheese", 1),
  ];

  it("finds added, removed, changed, and reordered foods", () => {
    const next = [
      food("salted_nuts", "Salted nuts", "snack", 1),
      food("olives", "Olives", "snack", 2),
      food("brie", "Brie", "cheese", 1, { fr: "Brie de Meaux" }),
      food("churros", "Churros", "dessert", 1),
    ];
    expect(diffFoodLists(live, next)).toEqual({
      added: ["churros"],
      removed: [],
      changed: ["brie"],
      reordered: ["salted_nuts", "olives"],
    });
    expect(isEmptyDiff(diffFoodLists(live, live))).toBe(true);
  });

  it("refuses to remove an in use food", () => {
    const diff = diffFoodLists(live, [live[0] as PairingFoodSeedRow]);
    expect(diff.removed).toEqual(["salted_nuts", "brie"]);
    expect(removedFoodsInUse(diff, new Set(["brie", "olives"]))).toEqual(["brie"]);
  });

  it("writes deletes, updates, inserts, and only the changed translations", () => {
    const next = [
      food("olives", "Green olives", "snack", 1),
      food("brie", "Brie", "cheese", 1, { fr: "Brie de Meaux" }),
      food("churros", "Churros", "dessert", 1),
    ];
    const sql = buildFoodListUpdateSql(live, next);
    expect(sql).toContain("delete from public.pairing_foods where id in ('salted_nuts');");
    expect(sql).toContain("('olives', 'Green olives', 'snack', 1)");
    expect(sql).toContain("('brie', 'Brie', 'cheese', 1)");
    expect(sql).toContain(
      "insert into public.pairing_foods (id, name, food_group, sort_order) values\n  ('churros', 'Churros', 'dessert', 1);",
    );
    expect(sql).toContain("('brie', 'fr', 'Brie de Meaux')");
    expect(sql).not.toContain("('brie', 'es',");
    expect(sql).toContain("('churros', 'es', 'Churros es')");
    expect(sql).toContain("on conflict (food_id, locale) do update set name = excluded.name;");
    expect(sql.indexOf("delete from public.pairing_foods")).toBeLessThan(
      sql.indexOf("update public.pairing_foods"),
    );
  });

  it("built backwards, deletes translations the old list did not have", () => {
    const withoutKo = [food("olives", "Olives", "snack", 1, { ko: undefined })];
    const sql = buildFoodListUpdateSql([food("olives", "Olives", "snack", 1)], withoutKo);
    expect(sql).toContain("delete from public.pairing_food_translations t");
    expect(sql).toContain("('olives', 'ko')");
  });
});

describe("toLiveFoodList", () => {
  it("joins translations, skips unknown locales, and sorts by group then sort order", () => {
    const list = toLiveFoodList(
      [
        { id: "brie", name: "Brie", food_group: "cheese", sort_order: 1 },
        { id: "olives", name: "Olives", food_group: "snack", sort_order: 2 },
        { id: "nuts", name: "Nuts", food_group: "snack", sort_order: 1 },
      ],
      [
        { food_id: "brie", locale: "fr", name: "Brie" },
        { food_id: "brie", locale: "en", name: "Brie" },
      ],
    );
    expect(list.map((f) => f.id)).toEqual(["nuts", "olives", "brie"]);
    expect(list[2]?.names).toEqual({ fr: "Brie" });
  });
});

describe("validateRecipePairingProposals", () => {
  const R1 = "11111111-1111-4111-8111-111111111111";
  const R2 = "22222222-2222-4222-8222-222222222222";
  const R3 = "33333333-3333-4333-8333-333333333333";
  const context = {
    foodIds: new Set(["salted_nuts", "brie", "oysters", "dark_chocolate"]),
    recipeIds: new Set([R1, R2, R3]),
    requireNoneReason: false,
  };
  const pick = (food_id: string) => ({ food_id, food_name: food_id, reason: "fits" });
  const recipe = (id: string, foods: readonly string[], none_reason: string | null = null) => ({
    id,
    name: `Recipe ${id.slice(0, 1)}`,
    pairings: foods.map(pick),
    none_reason,
  });

  it("returns the payload in file order with reasons and names stripped", () => {
    const result = validateRecipePairingProposals(
      [
        recipe(R1, ["oysters", "salted_nuts", "brie"]),
        recipe(R2, ["dark_chocolate", "brie"]),
        recipe(R3, [], "A shot, no food fits"),
      ],
      context,
    );
    expect(result).toEqual({
      ok: true,
      rows: [
        { id: R1, food_ids: ["oysters", "salted_nuts", "brie"] },
        { id: R2, food_ids: ["dark_chocolate", "brie"] },
        { id: R3, food_ids: [] },
      ],
    });
  });

  it("accepts a reviewed none with no reason on apply, and refuses it on propose", () => {
    expect(validateRecipePairingProposals([recipe(R1, [])], context).ok).toBe(true);
    const propose = validateRecipePairingProposals([recipe(R1, [])], {
      ...context,
      requireNoneReason: true,
    });
    expect(propose.ok).toBe(false);
  });

  it.each([
    ["one food", [recipe(R1, ["brie"])], "0, 2, or 3"],
    [
      "four foods",
      [recipe(R1, ["brie", "oysters", "salted_nuts", "dark_chocolate"])],
      "0, 2, or 3",
    ],
    ["a duplicate food", [recipe(R1, ["brie", "brie"])], "same food twice"],
    ["an unknown food", [recipe(R1, ["brie", "caviar"])], '"caviar" is not on the food list'],
    [
      "an unknown recipe",
      [recipe("44444444-4444-4444-8444-444444444444", [])],
      "unknown or deleted",
    ],
    ["a non uuid id", [recipe("margarita", [])], "recipe uuid"],
    ["foods and a none_reason", [recipe(R1, ["brie", "oysters"], "nothing fits")], "keep one"],
    ["a recipe listed twice", [recipe(R1, []), recipe(R1, ["brie", "oysters"])], "more than once"],
  ])("rejects %s", (_label, file, message) => {
    const result = validateRecipePairingProposals(file, context);
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.errors.join(" ")).toContain(message);
  });

  it("rejects a file that is not an array, or an entry missing pairings", () => {
    expect(validateRecipePairingProposals({}, context).ok).toBe(false);
    expect(validateRecipePairingProposals([{ id: R1 }], context).ok).toBe(false);
  });

  it("ignores edited review fields: food_name, reason, current", () => {
    const result = validateRecipePairingProposals(
      [{ id: R1, current: ["Brie"], pairings: [{ food_id: "brie" }, { food_id: "oysters" }] }],
      context,
    );
    expect(result).toEqual({ ok: true, rows: [{ id: R1, food_ids: ["brie", "oysters"] }] });
  });
});

describe("countPairingSets", () => {
  it("counts recipes with none, 2, and 3 foods", () => {
    expect(
      countPairingSets([
        { id: "a", food_ids: [] },
        { id: "b", food_ids: ["x", "y"] },
        { id: "c", food_ids: ["x", "y", "z"] },
        { id: "d", food_ids: ["x", "y"] },
      ]),
    ).toEqual({ none: 1, two: 2, three: 1 });
  });
});
