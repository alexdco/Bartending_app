import { describe, expect, it } from "vitest";
import { GUIDED_KEYWORDS, keywordsWithEnglish, textHasKeyword } from "./guidedKeywords";
import {
  buildGuidedSteps,
  findTimerStep,
  fnv1a,
  GUIDED_DEFAULT_SECONDS,
  GUIDED_RESUME_MAX_AGE_MS,
  guidedFingerprint,
  guidedResumeEntry,
  guidedResumeKey,
  guidedSourceFromRecipe,
  guidedTimerRemainingMs,
  guidedTimerSecondsLeft,
  guidedTimerStep,
  GUIDED_TIMER_FRESH_MS,
  guidedTimerShouldVibrate,
  guidedTimerTick,
  guidedTimerToggle,
  parseStepSeconds,
  readGuidedResume,
  resolveGuidedResume,
  GUIDED_TIMER_IDLE,
  type GuidedComposedText,
  type GuidedRecipeInput,
  type GuidedSource,
  type GuidedStep,
} from "./guidedMode";
import type { Locale } from "./locale";
import { SUPPORTED_LOCALES } from "./locale";
import { buildMocktailVersion } from "./mocktailVersion";
import type { RecipeIngredientDetail } from "./recipes";

// Spec 0103 AC-8 to AC-10 (timer) and AC-12 (resume).

const COMPOSED: GuidedComposedText = {
  addTo: () => "Add the ingredients to your shaker",
  combine: "Combine the ingredients",
  method: (method) => (method === "shake" ? "Shake" : "Stir"),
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
    straining: null,
    glass: "Coupe",
    lines: [],
    ...overrides,
  };
}

function steps(texts: readonly string[]): readonly GuidedStep[] {
  return texts.map((text, index) => ({
    index: index + 1,
    text,
    composed: false,
    composedRole: null,
    timer: null,
  }));
}

describe("keyword tables", () => {
  it("has an entry for every locale, each list non empty", () => {
    expect(Object.keys(GUIDED_KEYWORDS).sort()).toEqual([...SUPPORTED_LOCALES].sort());
    for (const locale of SUPPORTED_LOCALES) {
      const entry = GUIDED_KEYWORDS[locale];
      expect(entry.shake.length).toBeGreaterThan(0);
      expect(entry.stir.length).toBeGreaterThan(0);
      expect(entry.strainPour.length).toBeGreaterThan(0);
      expect(entry.seconds.length).toBeGreaterThan(0);
    }
  });

  it("matches whole words, or word starts for a trailing star", () => {
    const shake = keywordsWithEnglish("en", (k) => k.shake);
    expect(textHasKeyword("Shake hard with ice.", shake)).toBe(true);
    expect(textHasKeyword("Add everything to a shaker.", shake)).toBe(false);
    const es = keywordsWithEnglish("es", (k) => k.shake);
    expect(textHasKeyword("Agita brevemente hasta que esté combinado.", es)).toBe(true);
  });

  it("never treats a shaker word as a shake word", () => {
    const cases: readonly (readonly [Locale, string])[] = [
      ["hi", "एक शेकर में प्लिमाउथ जिन मिलाएं।"],
      ["zh", "在鸡尾酒摇酒壶中加入金酒。"],
      ["ja", "シェーカーに氷を満たします。"],
      ["ko", "셰이커에 얼음을 채워요."],
      ["ru", "Наполните шейкер льдом."],
    ];
    for (const [locale, text] of cases) {
      expect(
        textHasKeyword(
          text,
          keywordsWithEnglish(locale, (k) => k.shake),
        ),
      ).toBe(false);
    }
  });

  it("finds the shake and stir words in real translated catalog text", () => {
    const cases: readonly (readonly [Locale, "shake" | "stir", string])[] = [
      ["fr", "shake", "Secouez tous les ingrédients avec des glaçons."],
      ["pt", "shake", "Agite todos os ingredientes com gelo."],
      ["ru", "shake", "Встряхните все ингредиенты со льдом."],
      ["hi", "shake", "सभी सामग्रियों को बर्फ़ के साथ शेक करें।"],
      ["ja", "shake", "15～20秒間激しくシェイクして、十分に冷やします。"],
      ["ko", "shake", "섞일 때까지 잠깐 셰이크해요."],
      ["zh", "shake", "用冰块摇匀所有材料。"],
      ["es", "stir", "Remueve bien."],
      ["pt", "stir", "Mexa bem."],
      ["ru", "stir", "Осторожно помешивайте 20–30 секунд."],
      ["ja", "stir", "20～30秒間優しくステアして、よく冷やします。"],
      ["ko", "stir", "잘 저어요."],
      ["zh", "stir", "搅拌均匀。"],
    ];
    for (const [locale, method, text] of cases) {
      expect(
        textHasKeyword(
          text,
          keywordsWithEnglish(locale, (k) => k[method]),
        ),
        text,
      ).toBe(true);
    }
  });

  it("always checks the English list too", () => {
    expect(
      textHasKeyword(
        "Shake well.",
        keywordsWithEnglish("ja", (k) => k.shake),
      ),
    ).toBe(true);
  });
});

describe("parseStepSeconds", () => {
  it.each([
    ["Shake for 15 seconds.", "en", 15],
    ["Shake for 10–15 seconds.", "en", 15],
    ["Shake for 10-15 seconds.", "en", 15],
    ["Stir 10 to 15 sec.", "en", 15],
    ["Agita durante 10 a 12 segundos.", "es", 12],
    ["Secouez 8 secondes.", "fr", 8],
    ["Осторожно помешивайте 20–30 секунд, пока не охладится.", "ru", 30],
    ["20 से 30 सेकंड तक हिलाइए।", "hi", 30],
    ["20～30秒間優しくステアします。", "ja", 30],
    ["15~20초 동안 세게 셰이크해요.", "ko", 20],
    ["轻轻搅拌 20 至 30 秒直至充分冷却。", "zh", 30],
    ["猛烈摇匀 15-20 秒直至完全冰镇。", "zh", 20],
  ] as const)("reads %s", (text, language, expected) => {
    expect(parseStepSeconds(text, language)).toBe(expected);
  });

  it("clamps to 3 to 120 seconds", () => {
    expect(parseStepSeconds("Shake 1 second.", "en")).toBe(3);
    expect(parseStepSeconds("Stir for 300 seconds.", "en")).toBe(120);
  });

  it("ignores minutes, amounts, and text with no seconds", () => {
    expect(parseStepSeconds("Stir for 1 minute.", "en")).toBeNull();
    expect(parseStepSeconds("Add 1.5 oz rum and 2 strawberries.", "en")).toBeNull();
    expect(parseStepSeconds("Shake well.", "en")).toBeNull();
  });

  it("reads English seconds words in any language", () => {
    expect(parseStepSeconds("Shake 10 seconds.", "ko")).toBe(10);
  });
});

describe("findTimerStep", () => {
  it("offers no timer unless the method is shake or stir", () => {
    const list = steps(["Add rum to a glass.", "Shake well with ice."]);
    expect(findTimerStep(list, "build", "en")).toBeNull();
    expect(findTimerStep(list, null, "en")).toBeNull();
  });

  it("goes on the first step naming the method", () => {
    const list = steps(["Fill a shaker with ice.", "Shake for 12 seconds.", "Shake again."]);
    expect(findTimerStep(list, "shake", "en")).toBe(2);
  });

  it("falls back to the step before the first strain or pour step", () => {
    const list = steps(["Add rum and lime.", "Add ice.", "Strain into a coupe."]);
    expect(findTimerStep(list, "shake", "en")).toBe(2);
  });

  it("uses step 1 when the strain step is step 1", () => {
    const list = steps(["Strain everything over ice.", "Garnish with a lime wheel."]);
    expect(findTimerStep(list, "stir", "en")).toBe(1);
  });

  it("falls back to step ceil(total / 2)", () => {
    const list = steps(["One step here.", "Two step here.", "Three step here."]);
    expect(findTimerStep(list, "stir", "en")).toBe(2);
  });

  it("goes on the method step of the composed fallback", () => {
    const composed = buildGuidedSteps(
      source({ instructions: "Mix it.", straining: "Fine strain" }),
      COMPOSED,
    );
    expect(guidedTimerStep(composed)?.text).toBe("Shake");
  });
});

describe("buildGuidedSteps timer", () => {
  it("puts one timer on the shake step, its length read from the text", () => {
    const built = buildGuidedSteps(
      source({
        instructions: "Add rum and lime to a shaker.\nShake hard for 10–15 seconds.\nStrain.",
      }),
      COMPOSED,
    );
    expect(built.filter((step) => step.timer !== null)).toHaveLength(1);
    expect(built[1]?.timer).toEqual({ method: "shake", seconds: 15 });
  });

  it("reads the length from the step right after when its own text names none", () => {
    const built = buildGuidedSteps(
      source({
        method: "stir",
        instructions: "Stir with ice until cold.\nKeep going for 25 seconds.\nStrain into a glass.",
      }),
      COMPOSED,
    );
    expect(built[0]?.timer).toEqual({ method: "stir", seconds: 25 });
  });

  it("uses the defaults otherwise", () => {
    const shake = buildGuidedSteps(source({ instructions: "Shake well.\nStrain it." }), COMPOSED);
    expect(guidedTimerStep(shake)?.timer?.seconds).toBe(GUIDED_DEFAULT_SECONDS.shake);
    const stir = buildGuidedSteps(
      source({ method: "stir", instructions: "Stir it gently.\nStrain it out." }),
      COMPOSED,
    );
    expect(guidedTimerStep(stir)?.timer?.seconds).toBe(GUIDED_DEFAULT_SECONDS.stir);
  });

  it("gives a catalog recipe with no method no timer, even when its text says shake", () => {
    const built = buildGuidedSteps(
      source({ method: null, instructions: "Shake hard.\nStrain into a glass." }),
      COMPOSED,
    );
    expect(guidedTimerStep(built)).toBeNull();
  });
});

describe("timer state", () => {
  const total = 12_000;

  it("starts, pauses, resumes, and finishes from a stored end time", () => {
    const running = guidedTimerToggle(GUIDED_TIMER_IDLE, total, 1_000);
    expect(running).toEqual({ status: "running", endsAt: 13_000 });
    expect(guidedTimerSecondsLeft(running, total, 5_500)).toBe(8);

    const paused = guidedTimerToggle(running, total, 5_000);
    expect(paused).toEqual({ status: "paused", remainingMs: 8_000 });
    expect(guidedTimerRemainingMs(paused, total, 99_000)).toBe(8_000);

    const resumed = guidedTimerToggle(paused, total, 20_000);
    expect(resumed).toEqual({ status: "running", endsAt: 28_000 });
    expect(guidedTimerTick(resumed, 27_999)).toBe(resumed);
    expect(guidedTimerTick(resumed, 28_000)).toEqual({ status: "done" });
  });

  it("stays right after a long gap (the screen locked)", () => {
    const running = guidedTimerToggle(GUIDED_TIMER_IDLE, total, 0);
    expect(guidedTimerRemainingMs(running, total, 60_000)).toBe(0);
    expect(guidedTimerTick(running, 60_000)).toEqual({ status: "done" });
  });

  it("keeps a done timer done on tap", () => {
    expect(guidedTimerToggle({ status: "done" }, total, 0)).toEqual({ status: "done" });
  });
});

describe("guidedTimerShouldVibrate", () => {
  const running = { status: "running", endsAt: 12_000 } as const;

  it("vibrates when zero passes while the app is in front (AC-10)", () => {
    expect(guidedTimerShouldVibrate(running, 12_000, true)).toBe(true);
    expect(guidedTimerShouldVibrate(running, 12_249, true)).toBe(true);
  });

  it("stays silent when the timer ran out in the background and the first tick comes on return (AC-10)", () => {
    // The emulator case: 8 s past zero, the app already active when the overdue tick fires.
    expect(guidedTimerShouldVibrate(running, 20_000, true)).toBe(false);
    expect(guidedTimerShouldVibrate(running, 13_001, true)).toBe(false);
  });

  it("still counts a run out noticed exactly one second late as in front of you (AC-10)", () => {
    expect(guidedTimerShouldVibrate(running, 12_000 + GUIDED_TIMER_FRESH_MS, true)).toBe(true);
    expect(guidedTimerShouldVibrate(running, 12_000 + GUIDED_TIMER_FRESH_MS + 1, true)).toBe(false);
  });

  it("leaves room for several 250 ms redraw ticks, so a slow frame in front still vibrates", () => {
    expect(GUIDED_TIMER_FRESH_MS).toBeGreaterThanOrEqual(4 * 250);
  });

  it("never vibrates while the app is in the background, before zero, or when not running", () => {
    expect(guidedTimerShouldVibrate(running, 12_100, false)).toBe(false);
    expect(guidedTimerShouldVibrate(running, 11_999, true)).toBe(false);
    expect(guidedTimerShouldVibrate({ status: "paused", remainingMs: 0 }, 12_000, true)).toBe(
      false,
    );
    expect(guidedTimerShouldVibrate({ status: "done" }, 12_000, true)).toBe(false);
  });
});

describe("resume", () => {
  const now = new Date("2026-12-21T12:00:00.000Z");

  it("builds the key from kind, id, version, mocktail, and servings", () => {
    expect(
      guidedResumeKey({ kind: "recipe", id: "r1", versionId: null, mocktail: false, servings: 1 }),
    ).toBe("guided:v1:recipe:r1:none:0:1");
    expect(
      guidedResumeKey({ kind: "recipe", id: "r1", versionId: "v9", mocktail: true, servings: 4 }),
    ).toBe("guided:v1:recipe:r1:v9:1:4");
  });

  it("hashes with FNV 1a", () => {
    expect(fnv1a("")).toBe("811c9dc5");
    expect(fnv1a("a")).toBe("e40c292c");
  });

  it("fingerprints steps, raw lines, servings, and picks but not the unit", () => {
    const list = steps(["Shake it.", "Strain it."]);
    const lines = [{ name: "Rum", measure: "2 oz" }];
    const base = guidedFingerprint(list, lines, 1, {});
    expect(guidedFingerprint(list, lines, 1, {})).toBe(base);
    expect(guidedFingerprint(steps(["Shake it.", "Strain it now."]), lines, 1, {})).not.toBe(base);
    expect(guidedFingerprint(list, [{ name: "Rum", measure: "1 oz" }], 1, {})).not.toBe(base);
    expect(guidedFingerprint(list, lines, 2, {})).not.toBe(base);
    expect(guidedFingerprint(list, lines, 1, { "1": "x" })).not.toBe(base);
    expect(guidedFingerprint(list, lines, 1, { a: "1", b: "2" })).toBe(
      guidedFingerprint(list, lines, 1, { b: "2", a: "1" }),
    );
  });

  it("reads a fresh entry back and drops old, corrupt, or malformed ones", () => {
    const entry = guidedResumeEntry(
      { key: "k", fingerprint: "f", stepIndex: 3, checked: ["ing:1", "glass"] },
      now,
    );
    const raw = JSON.stringify(entry);
    expect(readGuidedResume(raw, new Date(now.getTime() + 60_000))).toEqual(entry);
    expect(readGuidedResume(raw, new Date(now.getTime() + GUIDED_RESUME_MAX_AGE_MS))).toBeNull();
    expect(readGuidedResume("{not json", now)).toBeNull();
    expect(readGuidedResume(JSON.stringify({ ...entry, stepIndex: -1 }), now)).toBeNull();
    expect(readGuidedResume(JSON.stringify({ ...entry, checked: [1] }), now)).toBeNull();
    expect(readGuidedResume(null, now)).toBeNull();
  });

  it("resumes on a matching fingerprint, clamped, and starts over on a changed one", () => {
    const entry = guidedResumeEntry(
      { key: "k", fingerprint: "f", stepIndex: 9, checked: ["ing:1"] },
      now,
    );
    expect(resolveGuidedResume(null, "f", 4)).toEqual({ kind: "fresh" });
    expect(resolveGuidedResume(entry, "f", 4)).toEqual({
      kind: "resume",
      stepIndex: 4,
      checked: ["ing:1"],
    });
    expect(resolveGuidedResume(entry, "other", 4)).toEqual({ kind: "changed" });
  });
});

describe("guidedSourceFromRecipe with a mocktail", () => {
  const rum: RecipeIngredientDetail = {
    ingredientId: "rum",
    name: "White rum",
    measure: "2 oz",
    sortOrder: 1,
    amountValue: 2,
    amountMaxValue: null,
    amountUnit: "oz",
    category: "spirit",
    isStaple: false,
    allergens: [],
    swapsReviewed: true,
    swaps: [],
    naSwaps: [
      {
        substituteIngredientId: "na-rum",
        name: "Zero proof rum",
        ratio: 1,
        note: null,
        category: "other",
        allergens: [],
      },
    ],
    abv: null,
    volumeRole: null,
    noMeasureReviewed: false,
  };
  const liqueur: RecipeIngredientDetail = {
    ...rum,
    ingredientId: "falernum",
    name: "Falernum",
    measure: "1/2 oz",
    sortOrder: 2,
    category: "liqueur",
    swaps: [],
    naSwaps: [],
  };
  const recipe: GuidedRecipeInput = {
    id: "r1",
    name: "Daiquiri",
    instructions: "Shake.",
    method: "shake",
    straining: null,
    glass: "Coupe",
    ingredients: [rum, liqueur],
  };

  it("lists each swapped line as its swap, and names a line with no swap", () => {
    const mocktail = buildMocktailVersion({ ingredients: recipe.ingredients, picks: {} });
    const built = guidedSourceFromRecipe(recipe, "en", mocktail);
    expect(built.lines[0]?.name).toBe("Zero proof rum");
    expect(built.lines[0]?.key).toBe("ing:1");
    expect(built.lines[1]?.name).toBe("Falernum");
    expect(built.lines[1]?.mocktailNote).toBe("no_swap");
    expect(built.lines[0]?.mocktailNote).toBeNull();
  });
});
