import { describe, expect, it } from "vitest";
import {
  buildGuidedChecklist,
  buildGuidedSteps,
  encodeGuidedPicks,
  guidedHasUnitToggle,
  guidedQuery,
  guidedShowsChecklistHint,
  guidedSourceFromRecipe,
  guidedSourceFromSubmission,
  guidedSourceFromVersion,
  isMostlyCjk,
  mergeShortPieces,
  parseGuidedParams,
  parseGuidedPicks,
  splitInstructions,
  splitSentences,
  type GuidedComposedText,
  type GuidedLine,
  type GuidedSource,
} from "./guidedMode";
import type { RecipeDetail, RecipeIngredientDetail } from "./recipes";
import type { RecipeVersionDetail } from "./recipeVersions";
import type { MyRecipeSubmission } from "./submissions";

const COMPOSED: GuidedComposedText = {
  addTo: (vessel) =>
    `Add the ingredients to your ${
      { shaker: "shaker", mixingGlass: "mixing glass", glass: "glass" }[vessel]
    }`,
  combine: "Combine the ingredients",
  method: (method) =>
    ({ shake: "Shake", stir: "Stir", build: "Build", blend: "Blend", layer: "Layer" })[method],
  serveIn: (glass) => `Serve in a ${glass}`,
};

function source(overrides: Partial<GuidedSource> = {}): GuidedSource {
  return {
    kind: "recipe",
    id: "r1",
    versionId: null,
    name: "Daiquiri",
    instructions: "",
    instructionsLanguage: "en",
    method: "shake",
    straining: "Double strain",
    glass: "Coupe",
    lines: [],
    ...overrides,
  };
}

function line(overrides: Partial<GuidedLine> = {}): GuidedLine {
  return {
    key: "ing:1",
    name: "White rum",
    measure: "2 oz",
    amountValue: 2,
    amountMaxValue: null,
    amountUnit: "oz",
    category: "spirit",
    ...overrides,
  };
}

const countText = (count: { value: number; maxValue: number | null; unit: string }) =>
  `${count.maxValue === null ? count.value : `${count.value}–${count.maxValue}`} ${count.unit}`;

describe("splitSentences", () => {
  it("cuts at a terminator before a space, never inside a number", () => {
    expect(splitSentences("Pour 1.5 oz rum into a shaker. Shake well! Strain?")).toEqual([
      "Pour 1.5 oz rum into a shaker.",
      "Shake well!",
      "Strain?",
    ]);
  });

  it("keeps a decimal comma and a trailing piece with no terminator", () => {
    expect(splitSentences("Add 1,5 cl syrup. Then stir")).toEqual([
      "Add 1,5 cl syrup.",
      "Then stir",
    ]);
  });

  it("cuts Hindi at the danda", () => {
    expect(splitSentences("बर्फ डालें। हिलाएं।")).toEqual(["बर्फ डालें।", "हिलाएं।"]);
  });

  it("cuts full width terminators with no space after them", () => {
    expect(splitSentences("加入冰块摇匀。滤入杯中！")).toEqual(["加入冰块摇匀。", "滤入杯中！"]);
  });
});

describe("mergeShortPieces", () => {
  it("merges a short piece into the one before it", () => {
    expect(
      mergeShortPieces(["Fill a shaker with ice.", "Shake.", "Strain into a chilled coupe."]),
    ).toEqual(["Fill a shaker with ice. Shake.", "Strain into a chilled coupe."]);
  });

  it("merges a short first piece into the next", () => {
    expect(mergeShortPieces(["Shake.", "Strain into a chilled coupe."])).toEqual([
      "Shake. Strain into a chilled coupe.",
    ]);
  });

  it("uses the 4 character limit for CJK and joins without a space", () => {
    expect(mergeShortPieces(["加冰块摇匀。", "滤。", "倒入鸡尾酒杯。"])).toEqual([
      "加冰块摇匀。滤。",
      "倒入鸡尾酒杯。",
    ]);
  });

  it("keeps a lone short piece", () => {
    expect(mergeShortPieces(["Stir."])).toEqual(["Stir."]);
  });
});

describe("isMostlyCjk", () => {
  it("reads Japanese, Korean, and Chinese as CJK, English as not", () => {
    expect(isMostlyCjk("シェイクする")).toBe(true);
    expect(isMostlyCjk("흔들어 주세요")).toBe(true);
    expect(isMostlyCjk("摇匀后倒入 30 ml")).toBe(true);
    expect(isMostlyCjk("Shake 30 ml")).toBe(false);
  });
});

describe("splitInstructions", () => {
  it("splits on line breaks when there are several lines", () => {
    expect(
      splitInstructions(
        "Add everything to a shaker with ice.\r\n\r\n  Shake hard for 12 seconds.  \nStrain into a coupe glass.",
      ),
    ).toEqual([
      "Add everything to a shaker with ice.",
      "Shake hard for 12 seconds.",
      "Strain into a coupe glass.",
    ]);
  });

  it("splits a single paragraph into sentences", () => {
    expect(
      splitInstructions(
        "Pour 1.5 oz rum and the lime juice into a shaker. Shake with ice and strain into a glass.",
      ),
    ).toEqual([
      "Pour 1.5 oz rum and the lime juice into a shaker.",
      "Shake with ice and strain into a glass.",
    ]);
  });
});

describe("buildGuidedSteps", () => {
  it("numbers steps from 1, cut from the text, unchanged", () => {
    const steps = buildGuidedSteps(
      source({
        instructions:
          "Add everything to a shaker with ice. Shake for 10–15 seconds. Strain into a coupe.",
      }),
      COMPOSED,
    );
    expect(steps.map((step) => [step.index, step.text, step.composed])).toEqual([
      [1, "Add everything to a shaker with ice.", false],
      [2, "Shake for 10–15 seconds.", false],
      [3, "Strain into a coupe.", false],
    ]);
  });

  it("falls back to composed steps when the text gives fewer than 2", () => {
    const steps = buildGuidedSteps(
      source({ instructions: "Mix it as a ordinary drink." }),
      COMPOSED,
    );
    expect(steps.map((step) => [step.text, step.composedRole])).toEqual([
      ["Add the ingredients to your shaker", "add"],
      ["Shake", "method"],
      ["Double strain", "straining"],
      ["Serve in a Coupe", "serve"],
    ]);
    expect(steps.every((step) => step.composed)).toBe(true);
  });

  it("picks the vessel by method and leaves out empty parts", () => {
    const stir = buildGuidedSteps(
      source({ method: "stir", straining: null, glass: null }),
      COMPOSED,
    );
    expect(stir.map((step) => step.text)).toEqual([
      "Add the ingredients to your mixing glass",
      "Stir",
    ]);
  });

  it("says Combine when the method is unknown, and always returns a step", () => {
    const steps = buildGuidedSteps(
      source({ method: null, straining: null, glass: "  ", instructions: "  " }),
      COMPOSED,
    );
    expect(steps).toEqual([
      {
        index: 1,
        text: "Combine the ingredients",
        composed: true,
        composedRole: "add",
        timer: null,
      },
    ]);
  });

  it("is deterministic", () => {
    const input = source({ instructions: "One line here.\nAnother line there." });
    expect(buildGuidedSteps(input, COMPOSED)).toEqual(buildGuidedSteps(input, COMPOSED));
  });
});

describe("buildGuidedChecklist", () => {
  const lines: readonly GuidedLine[] = [
    line({ key: "ing:1", name: "White rum", measure: "2 oz", amountValue: 2, amountUnit: "oz" }),
    line({
      key: "ing:2",
      name: "Lime juice",
      measure: "3/4-1 oz",
      amountValue: 0.75,
      amountMaxValue: 1,
      amountUnit: "oz",
      category: "citrus",
    }),
    line({
      key: "ing:3",
      name: "Angostura",
      measure: "2 dashes",
      amountValue: 2,
      amountUnit: "dash",
      category: "other",
    }),
    line({
      key: "ing:4",
      name: "Mint",
      measure: "a handful",
      amountValue: null,
      amountUnit: null,
      category: null,
    }),
  ];

  it("reads as the ingredient list at 1 serving, oz keeping the original text", () => {
    const rows = buildGuidedChecklist(lines, "Coupe", {
      unit: "oz",
      servings: 1,
      locale: "en",
      formatCount: countText,
    });
    expect(rows.map((row) => [row.key, row.kind, row.label, row.displayAmount])).toEqual([
      ["ing:1", "ingredient", "White rum", "2 oz"],
      ["ing:2", "ingredient", "Lime juice", "3/4-1 oz"],
      ["ing:3", "ingredient", "Angostura", "2 dashes"],
      ["ing:4", "ingredient", "Mint", "a handful"],
      ["glass", "glass", "Coupe", null],
    ]);
  });

  it("converts at 1 serving in ml, leaving unparsed lines as written", () => {
    const rows = buildGuidedChecklist(lines, null, {
      unit: "ml",
      servings: 1,
      locale: "en",
      formatCount: countText,
    });
    expect(rows.map((row) => row.displayAmount)).toEqual([
      "59.1 ml",
      "22.2–29.6 ml",
      "2 dashes",
      "a handful",
    ]);
    expect(rows.some((row) => row.kind === "glass")).toBe(false);
  });

  it("scales every line with no dilution above 1 serving, counts with no hint", () => {
    const rows = buildGuidedChecklist(lines, "Coupe", {
      unit: "ml",
      servings: 4,
      locale: "en",
      formatCount: countText,
    });
    expect(rows.map((row) => row.displayAmount)).toEqual([
      "236.6 ml",
      "88.7–118.3 ml",
      "8 dash",
      "a handful",
      null,
    ]);
  });

  it("keeps a part line and a shooter share unscaled", () => {
    const rows = buildGuidedChecklist(
      [
        line({ key: "ing:1", name: "Gin", measure: "2 parts", amountValue: 2, amountUnit: "part" }),
        line({
          key: "ing:2",
          name: "Kahlua",
          measure: "1 each",
          amountValue: 1,
          amountUnit: "each",
          category: "liqueur",
        }),
      ],
      null,
      { unit: "oz", servings: 3, locale: "en", formatCount: countText },
    );
    expect(rows.map((row) => row.displayAmount)).toEqual(["2 parts", "1 each"]);
  });

  it("localizes the decimal separator", () => {
    const rows = buildGuidedChecklist([line({ measure: "1.5 oz", amountValue: 1.5 })], null, {
      unit: "oz",
      servings: 1,
      locale: "fr",
      formatCount: countText,
    });
    expect(rows[0]?.displayAmount).toBe("1,5 oz");
  });
});

describe("guidedHasUnitToggle and guidedShowsChecklistHint", () => {
  it("shows the toggle only with a volume line", () => {
    expect(guidedHasUnitToggle([line()])).toBe(true);
    expect(
      guidedHasUnitToggle([
        line({ amountUnit: "part" }),
        line({ amountValue: null, amountUnit: null }),
      ]),
    ).toBe(false);
  });

  it("shows the hint for a non oz unit, servings above 1, or a mocktail", () => {
    expect(guidedShowsChecklistHint({ unit: "oz", servings: 1, mocktail: false })).toBe(false);
    expect(guidedShowsChecklistHint({ unit: "cl", servings: 1, mocktail: false })).toBe(true);
    expect(guidedShowsChecklistHint({ unit: "oz", servings: 2, mocktail: false })).toBe(true);
    expect(guidedShowsChecklistHint({ unit: "oz", servings: 1, mocktail: true })).toBe(true);
  });
});

describe("parseGuidedParams", () => {
  const VERSION = "0b5c8a3e-1111-4222-8333-944455556666";

  it("reads every param", () => {
    expect(
      parseGuidedParams({ unit: "ml", servings: "4", mocktail: "1", picks: "1:abc,2:def" }),
    ).toEqual({
      unit: "ml",
      servings: 4,
      versionId: null,
      mocktail: true,
      picks: { "1": "abc", "2": "def" },
    });
  });

  it("drops bad values", () => {
    expect(
      parseGuidedParams({ unit: "parts", servings: "1", version: "nope", mocktail: "yes" }),
    ).toEqual({
      unit: "oz",
      servings: 1,
      versionId: null,
      mocktail: false,
      picks: {},
    });
    expect(parseGuidedParams({ unit: "l", servings: "501" }).servings).toBe(1);
    expect(parseGuidedParams({ servings: "2.5" }).servings).toBe(1);
  });

  it("ignores mocktail with a version and takes the first of a repeated param", () => {
    expect(
      parseGuidedParams({ version: VERSION, mocktail: "1", picks: "1:a", unit: ["cl", "ml"] }),
    ).toEqual({
      unit: "cl",
      servings: 1,
      versionId: VERSION,
      mocktail: false,
      picks: {},
    });
  });
});

describe("picks", () => {
  it("round trips encoded keys and caps at 20 pairs", () => {
    const picks = { "a:b": "x,y", "2": "z" };
    expect(parseGuidedPicks(encodeGuidedPicks(picks))).toEqual(picks);
    const many = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [String(i), `s${i}`]));
    expect(Object.keys(parseGuidedPicks(encodeGuidedPicks(many)))).toHaveLength(20);
  });

  it("drops malformed pairs", () => {
    expect(parseGuidedPicks("1:a,broken,2:,%E0%A4%A:x,3:b")).toEqual({ "1": "a", "3": "b" });
  });
});

describe("guidedQuery", () => {
  it("carries servings only above 1 and mocktail only without a version", () => {
    expect(guidedQuery({ unit: "oz", servings: null })).toEqual({ unit: "oz" });
    expect(guidedQuery({ unit: "ml", servings: 1 })).toEqual({ unit: "ml" });
    expect(guidedQuery({ unit: "cl", servings: 4, mocktail: true, picks: { "1": "abc" } })).toEqual(
      {
        unit: "cl",
        servings: "4",
        mocktail: "1",
        picks: "1:abc",
      },
    );
    expect(
      guidedQuery({
        unit: "oz",
        servings: null,
        versionId: "v1",
        mocktail: true,
        picks: { "1": "a" },
      }),
    ).toEqual({
      unit: "oz",
      version: "v1",
    });
  });
});

describe("source adapters", () => {
  const ingredient = (sortOrder: number, name: string): RecipeIngredientDetail => ({
    ingredientId: `i${sortOrder}`,
    name,
    measure: "1 oz",
    sortOrder,
    amountValue: 1,
    amountMaxValue: null,
    amountUnit: "oz",
    category: "spirit",
    isStaple: false,
    allergens: null,
    swapsReviewed: false,
    swaps: [],
    naSwaps: [],
    abv: null,
    volumeRole: null,
    noMeasureReviewed: false,
  });
  const recipe = {
    id: "r1",
    name: "Negroni",
    instructions: "Stir.",
    method: "stir",
    straining: "Strain",
    glass: "Rocks",
    ingredients: [ingredient(1, "Gin"), ingredient(2, "Campari")],
  } as unknown as RecipeDetail;

  it("maps a catalog recipe with sort order keys", () => {
    const mapped = guidedSourceFromRecipe(recipe, "es");
    expect(mapped).toMatchObject({
      kind: "recipe",
      id: "r1",
      versionId: null,
      instructionsLanguage: "es",
      method: "stir",
      straining: "Strain",
      glass: "Rocks",
    });
    expect(mapped.lines.map((l) => l.key)).toEqual(["ing:1", "ing:2"]);
  });

  it("maps a version with its original's glass, method, and straining, or none", () => {
    const version = {
      id: "v1",
      name: "My Negroni",
      instructions: "Stir it.",
      recipeId: "r1",
      lines: [{ ...ingredient(3, "Gin"), storedName: "Gin", ingredientId: null }],
    } as unknown as RecipeVersionDetail;
    expect(guidedSourceFromVersion(version, recipe, "en")).toMatchObject({
      id: "r1",
      versionId: "v1",
      method: "stir",
      glass: "Rocks",
      instructions: "Stir it.",
    });
    expect(guidedSourceFromVersion(version, null, "en")).toMatchObject({
      method: null,
      straining: null,
      glass: null,
    });
  });

  it("maps a submission, parsing measures, with no method", () => {
    const submission = {
      id: "s1",
      name: "House sour",
      instructions: "Shake. Strain.",
      locale: "xx",
      glass: null,
      ingredients: [
        { name: "Bourbon", measure: "2 oz" },
        { name: "Egg white", measure: null },
      ],
    } as unknown as MyRecipeSubmission;
    const mapped = guidedSourceFromSubmission(submission);
    expect(mapped).toMatchObject({ kind: "submission", method: null, instructionsLanguage: "en" });
    expect(mapped.lines).toEqual([
      {
        key: "ing:0",
        name: "Bourbon",
        measure: "2 oz",
        amountValue: 2,
        amountMaxValue: null,
        amountUnit: "oz",
        category: null,
      },
      {
        key: "ing:1",
        name: "Egg white",
        measure: null,
        amountValue: null,
        amountMaxValue: null,
        amountUnit: null,
        category: null,
      },
    ]);
  });
});
