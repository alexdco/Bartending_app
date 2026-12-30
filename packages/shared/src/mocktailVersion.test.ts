import { describe, expect, it } from "vitest";
import {
  buildMocktailVersion,
  defaultMocktailPicks,
  hasFullMocktailVersion,
  isMocktailEligible,
  mocktailCounts,
  mocktailLineKey,
  type MocktailLine,
} from "./mocktailVersion";
import { toNaSwaps, type NaSwap, type RecipeIngredientDetail } from "./recipes";
import { substituteRatioPhrase } from "./substitutes";

function swap(id: string, extra: Partial<NaSwap> = {}): NaSwap {
  return {
    substituteIngredientId: id,
    name: `NA ${id}`,
    ratio: 1,
    note: null,
    category: "other",
    allergens: [],
    ...extra,
  };
}

function line(
  ingredientId: string,
  sortOrder: number,
  extra: Partial<RecipeIngredientDetail> = {},
): RecipeIngredientDetail {
  return {
    ingredientId,
    name: ingredientId,
    measure: "1 oz",
    sortOrder,
    amountValue: 1,
    amountMaxValue: null,
    amountUnit: "oz",
    category: "spirit",
    isStaple: false,
    allergens: [],
    swapsReviewed: false,
    swaps: [],
    naSwaps: [],
    abv: null,
    volumeRole: null,
    noMeasureReviewed: false,
    ...extra,
  };
}

const negroni: readonly RecipeIngredientDetail[] = [
  line("gin", 0, { naSwaps: [swap("na-gin", { note: "Juniper forward" })] }),
  line("campari", 1, { category: "liqueur", naSwaps: [swap("na-bitter")] }),
  line("vermouth", 2, { category: "liqueur", naSwaps: [swap("na-vermouth")] }),
];

function byKey(lines: readonly MocktailLine[], key: string): MocktailLine {
  const found = lines.find((l) => l.lineKey === key);
  if (found === undefined) {
    throw new Error(`no line ${key}`);
  }
  return found;
}

describe("isMocktailEligible (AC-1)", () => {
  it("is eligible when an alcoholic line has a swap", () => {
    expect(isMocktailEligible({ mocktailSafe: false, ingredients: [...negroni] })).toBe(true);
  });

  it("is never eligible for a mocktail safe recipe", () => {
    expect(isMocktailEligible({ mocktailSafe: true, ingredients: [...negroni] })).toBe(false);
  });

  it("is not eligible when no alcoholic line has a swap", () => {
    expect(
      isMocktailEligible({
        mocktailSafe: false,
        ingredients: [line("gin", 0), line("lime", 1, { category: "citrus" })],
      }),
    ).toBe(false);
  });

  it("ignores swaps on a non alcoholic line", () => {
    expect(
      isMocktailEligible({
        mocktailSafe: false,
        ingredients: [
          line("gin", 0),
          line("lime", 1, { category: "citrus", naSwaps: [swap("x")] }),
        ],
      }),
    ).toBe(false);
  });

  it("counts a null category line as alcoholic", () => {
    expect(
      isMocktailEligible({
        mocktailSafe: false,
        ingredients: [line("mystery", 0, { category: null, naSwaps: [swap("x")] })],
      }),
    ).toBe(true);
  });

  it("fails closed on an alcoholic swap that slipped through", () => {
    expect(
      isMocktailEligible({
        mocktailSafe: false,
        ingredients: [line("gin", 0, { naSwaps: [swap("vodka", { category: "spirit" })] })],
      }),
    ).toBe(false);
  });
});

describe("buildMocktailVersion", () => {
  it("swaps every alcoholic line and calls it fully alcohol free (AC-3, AC-7)", () => {
    const version = buildMocktailVersion({ ingredients: negroni, picks: {} });

    expect(version.fullyAlcoholFree).toBe(true);
    expect(version.remainingAlcoholic).toEqual([]);
    expect(version.lines.map((l) => l.kind)).toEqual(["swapped", "swapped", "swapped"]);

    const gin = byKey(version.lines, "0");
    expect(gin).toMatchObject({
      ingredientId: "na-gin",
      originalIngredientId: "gin",
      name: "NA na-gin",
      category: "other",
      isStaple: false,
      measure: "1 oz",
      amountUnit: "oz",
      original: { ingredientId: "gin", name: "gin" },
      note: "Juniper forward",
      ratioPhrase: null,
    });
  });

  it("scales both ends of a range by the ratio and keeps the unit (AC-3)", () => {
    const version = buildMocktailVersion({
      ingredients: [
        line("gin", 0, {
          amountValue: 2,
          amountMaxValue: 3,
          amountUnit: "dash",
          swaps: [],
          naSwaps: [swap("na-gin", { ratio: 1.5 })],
        }),
      ],
      picks: {},
    });
    expect(version.lines[0]).toMatchObject({
      amountValue: 3,
      amountMaxValue: 4.5,
      amountUnit: "dash",
    });
  });

  it("never adds a ratio phrase to a parseable amount (AC-3)", () => {
    const version = buildMocktailVersion({
      ingredients: [line("gin", 0, { naSwaps: [swap("na-gin", { ratio: 0.5 })] })],
      picks: {},
    });
    expect(version.lines[0]?.ratioPhrase).toBeNull();
    expect(version.lines[0]?.amountValue).toBe(0.5);
  });

  it("keeps the measure text of an unparseable amount and adds a phrase off ratio 1 (AC-4)", () => {
    const topUp = (ratio: number) =>
      buildMocktailVersion({
        ingredients: [
          line("champagne", 0, {
            category: "wine_beer",
            measure: "top up",
            amountValue: null,
            amountUnit: null,
            swaps: [],
            naSwaps: [swap("na-sparkling", { ratio })],
          }),
        ],
        picks: {},
      }).lines[0];

    expect(topUp(1)).toMatchObject({ measure: "top up", amountValue: null, ratioPhrase: null });
    expect(topUp(0.5)?.ratioPhrase).toEqual({ key: "half", approximate: false });
    expect(topUp(0.6)?.ratioPhrase).toEqual({ key: "twoThirds", approximate: true });
  });

  it("leaves non alcoholic lines and staples unchanged (AC-3)", () => {
    const lime = line("lime", 1, { category: "citrus" });
    const ice = line("ice", 2, { category: "other", isStaple: true });
    const version = buildMocktailVersion({ ingredients: [negroni[0]!, lime, ice], picks: {} });

    expect(byKey(version.lines, "1")).toMatchObject({ ...lime, kind: "unchanged", original: null });
    expect(byKey(version.lines, "2")).toMatchObject({ ...ice, kind: "unchanged", isStaple: true });
  });

  it("labels lines without a swap honestly and lists them in recipe order (AC-6, AC-7)", () => {
    const version = buildMocktailVersion({
      ingredients: [
        line("bitters", 0, { category: "liqueur", swapsReviewed: true, measure: "2 dashes" }),
        negroni[0]!,
        line("unreviewed", 2, { category: "spirit", swapsReviewed: false }),
        line("unclassified", 3, { category: null, swapsReviewed: true }),
      ],
      picks: {},
    });

    expect(version.lines.map((l) => l.kind)).toEqual([
      "no_swap",
      "swapped",
      "not_checked",
      "not_checked",
    ]);
    expect(version.fullyAlcoholFree).toBe(false);
    expect(version.remainingAlcoholic.map((r) => r.name)).toEqual([
      "bitters",
      "unreviewed",
      "unclassified",
    ]);
    expect(byKey(version.lines, "0")).toMatchObject({ ingredientId: "bitters", amountValue: 1 });
  });

  it("follows a pick, falls back on an unknown one, and lists every option (AC-5)", () => {
    const gin = line("gin", 0, {
      amountValue: 2,
      swaps: [],
      naSwaps: [swap("na-gin-a"), swap("na-gin-b", { ratio: 0.5, note: "Lighter" })],
    });

    const picked = buildMocktailVersion({ ingredients: [gin], picks: { "0": "na-gin-b" } })
      .lines[0];
    expect(picked).toMatchObject({ ingredientId: "na-gin-b", amountValue: 1, note: "Lighter" });
    expect(
      picked?.alternatives.map((a) => [a.substituteIngredientId, a.selected, a.amountValue]),
    ).toEqual([
      ["na-gin-a", false, 2],
      ["na-gin-b", true, 1],
    ]);

    const fallback = buildMocktailVersion({ ingredients: [gin], picks: { "0": "nope" } }).lines[0];
    expect(fallback?.ingredientId).toBe("na-gin-a");
  });

  it("keeps two lines that swap to the same ingredient separate, with independent picks (AC-5, AC-9)", () => {
    const rums = [
      line("white-rum", 0, { naSwaps: [swap("na-rum"), swap("na-other")] }),
      line("dark-rum", 1, { naSwaps: [swap("na-rum"), swap("na-other")] }),
    ];

    const same = buildMocktailVersion({ ingredients: rums, picks: {} });
    expect(same.lines.map((l) => [l.lineKey, l.ingredientId, l.alreadyInDrink])).toEqual([
      ["0", "na-rum", false],
      ["1", "na-rum", false],
    ]);

    const split = buildMocktailVersion({ ingredients: rums, picks: { "1": "na-other" } });
    expect(split.lines.map((l) => l.ingredientId)).toEqual(["na-rum", "na-other"]);
  });

  it("flags a swap that is another line's original ingredient, never its own (AC-9)", () => {
    const version = buildMocktailVersion({
      ingredients: [
        line("gin", 0, { naSwaps: [swap("tonic")] }),
        line("tonic", 1, { category: "other" }),
        line("vodka", 2, { naSwaps: [swap("vodka-na")] }),
      ],
      picks: {},
    });
    expect(version.lines.map((l) => l.alreadyInDrink)).toEqual([true, false, false]);
  });

  it("tags added allergens and unknown allergens (AC-8)", () => {
    const version = buildMocktailVersion({
      ingredients: [
        line("gin", 0, {
          allergens: ["sulfites"],
          swaps: [],
          naSwaps: [swap("a", { allergens: ["sulfites", "milk"] })],
        }),
        line("rum", 1, { allergens: null, naSwaps: [swap("b", { allergens: ["egg"] })] }),
        line("tequila", 2, { naSwaps: [swap("c", { allergens: null })] }),
      ],
      picks: {},
    });

    expect(version.lines.map((l) => [l.addedAllergens, l.allergensUnknown, l.allergens])).toEqual([
      [["milk"], false, ["sulfites", "milk"]],
      [["egg"], false, ["egg"]],
      [[], true, null],
    ]);
  });

  it("drops an alcoholic swap on the client even if one arrives (AC-14)", () => {
    const version = buildMocktailVersion({
      ingredients: [
        line("gin", 0, { swapsReviewed: true, naSwaps: [swap("vodka", { category: "spirit" })] }),
      ],
      picks: {},
    });
    expect(version.lines[0]).toMatchObject({ kind: "no_swap", ingredientId: "gin" });
  });

  it("uses the sort order as the line key", () => {
    expect(mocktailLineKey({ sortOrder: 7 })).toBe("7");
  });
});

describe("mocktailCounts (AC-15)", () => {
  it("counts swapped lines and both kinds of unswapped alcoholic lines", () => {
    const version = buildMocktailVersion({
      ingredients: [
        negroni[0]!,
        line("bitters", 1, { category: "liqueur", swapsReviewed: true }),
        line("mystery", 2, { category: null }),
        line("lime", 3, { category: "citrus" }),
      ],
      picks: {},
    });
    expect(mocktailCounts(version)).toEqual({
      fullyAlcoholFree: false,
      swappedCount: 1,
      noSwapCount: 2,
    });
  });
});

describe("toNaSwaps", () => {
  const good = {
    substitute_ingredient_id: "na-gin",
    name: "Non alcoholic gin",
    ratio: "1.00",
    note: "Juniper",
    category: "other",
    allergens: null,
  };

  it("maps a well formed row", () => {
    expect(toNaSwaps([good])).toEqual([
      {
        substituteIngredientId: "na-gin",
        name: "Non alcoholic gin",
        ratio: 1,
        note: "Juniper",
        category: "other",
        allergens: null,
      },
    ]);
  });

  it("reads a missing or malformed field as no swaps", () => {
    expect(toNaSwaps(undefined)).toEqual([]);
    expect(toNaSwaps(null)).toEqual([]);
    expect(toNaSwaps({})).toEqual([]);
  });

  it("drops alcoholic, unclassified, unknown, and malformed swaps", () => {
    expect(
      toNaSwaps([
        { ...good, category: "spirit" },
        { ...good, category: null },
        { ...good, category: undefined },
        { ...good, category: "mystery" },
        { ...good, ratio: "x" },
        { ...good, ratio: 0 },
        { ...good, name: 3 },
        null,
        "x",
      ]),
    ).toEqual([]);
  });

  it("keeps at most 3 and reads a non string note as none", () => {
    const rows = ["a", "b", "c", "d"].map((id) => ({
      ...good,
      substitute_ingredient_id: id,
      note: 4,
    }));
    const mapped = toNaSwaps(rows);
    expect(mapped.map((s) => s.substituteIngredientId)).toEqual(["a", "b", "c"]);
    expect(mapped.every((s) => s.note === null)).toBe(true);
  });
});

describe("substituteRatioPhrase", () => {
  it("is null at ratio 1 and within ±0.01 of it", () => {
    expect(substituteRatioPhrase(1)).toBeNull();
    expect(substituteRatioPhrase(1.005)).toBeNull();
  });

  it("names the nearest step, approximate outside ±0.01", () => {
    expect(substituteRatioPhrase(2)).toEqual({ key: "double", approximate: false });
    expect(substituteRatioPhrase(0.335)).toEqual({ key: "third", approximate: false });
    expect(substituteRatioPhrase(1.4)).toEqual({ key: "oneAndHalf", approximate: true });
  });
});

describe("hasFullMocktailVersion (spec 0097 AC-1)", () => {
  it("is true when every alcoholic line has a swap", () => {
    expect(hasFullMocktailVersion({ mocktailSafe: false, ingredients: [...negroni] })).toBe(true);
  });

  it("is false when one alcoholic line has no swap (a Manhattan with bitters)", () => {
    const manhattan = [
      line("rye", 0, { naSwaps: [swap("na-whiskey")] }),
      line("bitters", 1, { category: null }),
    ];
    expect(hasFullMocktailVersion({ mocktailSafe: false, ingredients: manhattan })).toBe(false);
  });

  it("is false for a mocktail safe recipe and for one with no alcoholic line", () => {
    expect(hasFullMocktailVersion({ mocktailSafe: true, ingredients: [...negroni] })).toBe(false);
    const lemonade = [line("lemon", 0, { category: "citrus" })];
    expect(hasFullMocktailVersion({ mocktailSafe: false, ingredients: lemonade })).toBe(false);
  });

  it("ignores an alcoholic swap the RPC should never send", () => {
    const odd = [line("gin", 0, { naSwaps: [swap("vodka", { category: "spirit" })] })];
    expect(hasFullMocktailVersion({ mocktailSafe: false, ingredients: odd })).toBe(false);
  });

  it("counts an alcoholic staple line, so it needs a swap too", () => {
    const withStaple = [...negroni, line("angostura", 3, { isStaple: true, category: "liqueur" })];
    expect(hasFullMocktailVersion({ mocktailSafe: false, ingredients: withStaple })).toBe(false);
  });
});

describe("defaultMocktailPicks (spec 0097 AC-10)", () => {
  const ranked = [
    line("gin", 0, { naSwaps: [swap("na-gin-a"), swap("na-gin-b"), swap("na-gin-c")] }),
    line("campari", 1, { category: "liqueur", naSwaps: [swap("na-bitter")] }),
    line("lime", 2, { category: "citrus" }),
  ];

  it("picks the first owned swap in rank order", () => {
    const picks = defaultMocktailPicks(ranked, new Set(["na-gin-c", "na-gin-b"]));
    expect(picks).toEqual({ "0": "na-gin-b" });
    expect(
      byKey(buildMocktailVersion({ ingredients: ranked, picks }).lines, "0").ingredientId,
    ).toBe("na-gin-b");
  });

  it("leaves out lines with no owned swap, so the first swap is used", () => {
    expect(defaultMocktailPicks(ranked, new Set(["lime", "gin"]))).toEqual({});
  });

  it("lets an explicit pick win over the owned default", () => {
    const picks = { ...defaultMocktailPicks(ranked, new Set(["na-gin-b"])), "0": "na-gin-a" };
    expect(
      byKey(buildMocktailVersion({ ingredients: ranked, picks }).lines, "0").ingredientId,
    ).toBe("na-gin-a");
  });

  it("never picks an alcoholic swap even when owned", () => {
    const odd = [
      line("gin", 0, { naSwaps: [swap("vodka", { category: "spirit" }), swap("na-gin")] }),
    ];
    expect(defaultMocktailPicks(odd, new Set(["vodka"]))).toEqual({});
  });
});
