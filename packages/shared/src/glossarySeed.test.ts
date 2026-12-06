import { describe, expect, it } from "vitest";
import { foldGlossaryText } from "./glossary";
import {
  buildGlossaryMatchReport,
  buildGlossarySeedSql,
  countGlossaryCandidates,
  GLOSSARY_CANDIDATES,
  nameWords,
  uncoveredGlossaryPhrases,
  validateGlossaryProposals,
  type GlossaryProposal,
} from "./glossarySeed";
import { SUPPORTED_LOCALES, type Locale } from "./locale";

const ARTICLE_ID = "11111111-1111-4111-8111-111111111111";

const proposal = (overrides: Partial<GlossaryProposal> = {}): GlossaryProposal => ({
  slug: "dry-shake",
  reviewed: true,
  link_in_text: true,
  learn_article_id: null,
  learn_article_title: null,
  locales: {
    en: {
      name: "Dry shake",
      definition: "Shaking without ice first, so the foam builds.",
      forms: ["dry shake", "dry-shake"],
    },
  },
  ...overrides,
});

const errorsOf = (raw: unknown, known: ReadonlySet<string> = new Set()): readonly string[] => {
  const result = validateGlossaryProposals(raw, known);
  return result.ok ? [] : result.errors;
};

const emptyByLocale = <T>(): Record<Locale, readonly T[]> =>
  Object.fromEntries(SUPPORTED_LOCALES.map((locale) => [locale, []])) as unknown as Record<
    Locale,
    readonly T[]
  >;

describe("GLOSSARY_CANDIDATES", () => {
  it("has unique slugs and no two forms that fold to the same text", () => {
    const slugs = GLOSSARY_CANDIDATES.map((c) => c.slug);
    const forms = GLOSSARY_CANDIDATES.flatMap((c) =>
      c.forms.map((form) => foldGlossaryText(form).folded),
    );
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(new Set(forms).size).toBe(forms.length);
  });
});

describe("countGlossaryCandidates", () => {
  const texts = [
    { recipeName: "Whiskey Sour", text: "Dry shake, then shake with ice. Shake again." },
    { recipeName: "Martini", text: "Stir with ice and strain." },
    { recipeName: "Shake", text: "A milkshake, nothing else." },
  ];

  it("counts recipes the way the apps link, longest form first", () => {
    const counts = countGlossaryCandidates(GLOSSARY_CANDIDATES, texts);
    const bySlug = new Map(counts.map((count) => [count.slug, count]));
    expect(bySlug.get("dry-shake")?.recipes).toBe(1);
    expect(bySlug.get("dry-shake")?.formCounts["dry shake"]).toBe(1);
    expect(bySlug.get("shake")?.recipes).toBe(1);
    expect(bySlug.get("stir")?.examples).toEqual(["Martini"]);
    expect(counts[0]?.recipes).toBeGreaterThanOrEqual(counts[counts.length - 1]?.recipes ?? 0);
  });
});

describe("uncoveredGlossaryPhrases", () => {
  it("lists frequent words no candidate covers, skipping excluded name words", () => {
    const texts = [
      { recipeName: "A", text: "Swirl the lime gently, then swirl again." },
      { recipeName: "B", text: "Swirl the lime and shake." },
    ];
    const { words } = uncoveredGlossaryPhrases(GLOSSARY_CANDIDATES, texts, nameWords(["Lime"]));
    expect(words).toEqual([{ text: "swirl", recipes: 2 }]);
  });
});

describe("validateGlossaryProposals", () => {
  it("accepts a reviewed file and lists unreviewed terms", () => {
    const result = validateGlossaryProposals(
      [proposal(), proposal({ slug: "stir", reviewed: false })],
      new Set(),
    );
    expect(result).toMatchObject({ ok: true, unreviewed: ["stir"] });
  });

  it("refuses a term with no en row", () => {
    expect(
      errorsOf([proposal({ locales: { es: { name: "Agitado", definition: "x", forms: ["a"] } } })]),
    ).toEqual(['"dry-shake": has no en row.']);
  });

  it("refuses two forms in one locale that fold to the same text, across terms", () => {
    const other = proposal({
      slug: "shake",
      locales: { en: { name: "Shake", definition: "Shake it.", forms: ["Dry  Shake"] } },
    });
    expect(errorsOf([proposal(), other])).toEqual([
      'en: "dry shake" (dry-shake) and "Dry  Shake" (shake) are the same after folding.',
    ]);
  });

  it("refuses a ja, ko, or zh form shorter than 2 characters", () => {
    const short = proposal({
      locales: {
        ...proposal().locales,
        ko: { name: "드라이 셰이크", definition: "얼음 없이 먼저 흔들기.", forms: ["셰"] },
      },
    });
    expect(errorsOf([short])).toEqual(['"dry-shake" ko: form "셰" is shorter than 2 characters.']);
  });

  it("refuses values that break the database rules", () => {
    const bad = proposal({
      slug: "Dry Shake",
      learn_article_id: ARTICLE_ID,
      locales: { en: { name: " ", definition: "x".repeat(281), forms: [" dry shake"] } },
    });
    expect(errorsOf([bad])).toHaveLength(5);
    expect(errorsOf([bad], new Set([ARTICLE_ID]))).toHaveLength(4);
  });

  it("refuses a malformed file", () => {
    expect(errorsOf([{ slug: "x" }]).length).toBeGreaterThan(0);
  });
});

describe("buildGlossarySeedSql", () => {
  it("replaces every row and quotes text", () => {
    const sql = buildGlossarySeedSql([
      proposal({
        learn_article_id: ARTICLE_ID,
        locales: {
          en: { name: "Dry shake", definition: "Don't add ice yet.", forms: ["dry shake"] },
        },
      }),
    ]);
    expect(sql).toContain("delete from public.glossary_terms;");
    expect(sql).toContain("'Don''t add ice yet.'");
    expect(sql).toContain(`where a.id = '${ARTICLE_ID}'::uuid`);
    expect(sql.trim().endsWith("commit;")).toBe(true);
  });
});

describe("buildGlossaryMatchReport", () => {
  it("counts recipes per locale and flags unmatched and inside word forms", () => {
    const entries = [
      proposal({
        locales: {
          en: { name: "Dry shake", definition: "d", forms: ["dry shake", "dry shook"] },
          ja: { name: "ドライシェイク", definition: "d", forms: ["シェイク"] },
        },
      }),
    ];
    const textsByLocale = {
      ...emptyByLocale<{ recipeName: string; text: string }>(),
      en: [{ recipeName: "Sour", text: "Dry shake hard." }],
      ja: [{ recipeName: "Sour", text: "氷なしでシェイクする。" }],
    };
    const namesByLocale = { ...emptyByLocale<string>(), ja: ["ミルクシェイク"] };
    const report = buildGlossaryMatchReport({ entries, textsByLocale, namesByLocale });
    expect(report).toContain("| dry-shake | 1 | no row | no row | no row | no row | no row | 1 |");
    expect(report).toContain('dry-shake: "dry shook"');
    expect(report).toContain('dry-shake: "シェイク" inside "ミルクシェイク"');
    expect(report).toMatch(/Read more article\n\n- dry-shake/);
  });
});
