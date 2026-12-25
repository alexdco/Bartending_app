import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import {
  cutGlossarySample,
  EMPTY_GLOSSARY_DRAFT,
  fetchAdminGlossaryTerm,
  filterAdminGlossaryRows,
  glossaryDraftFromTerm,
  glossaryLocaleStatus,
  isGlossaryEnglishValid,
  pickGlossaryDraftRecipes,
  saveAdminGlossaryTerm,
  suggestGlossarySlug,
  toGlossarySavePayload,
  toGlossaryWriteFailure,
  validateGlossaryTermDraft,
  type AdminGlossaryListRow,
  type GlossaryOtherForm,
  type GlossaryTermDraft,
} from "./adminGlossary";
import type { Database } from "./database.types";
import { fetchAllRows } from "./fetchAllRows";
import type { Locale } from "./locale";

const TERM = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";

const draft = (
  locales: Partial<Record<Locale, { name?: string; definition?: string; forms?: string[] }>>,
  overrides: Partial<GlossaryTermDraft> = {},
): GlossaryTermDraft => ({
  ...EMPTY_GLOSSARY_DRAFT,
  slug: null,
  ...overrides,
  locales: {
    ...EMPTY_GLOSSARY_DRAFT.locales,
    ...Object.fromEntries(
      Object.entries(locales).map(([locale, entry]) => [
        locale,
        { name: entry?.name ?? "", definition: entry?.definition ?? "", forms: entry?.forms ?? [] },
      ]),
    ),
  },
});

const english = { name: "Dry shake", definition: "Shake without ice first.", forms: ["dry shake"] };

const codes = (issues: readonly { code: string; locale: Locale | null; form?: string }[]) =>
  issues.map(
    (issue) => `${issue.locale ?? "-"}:${issue.code}${issue.form ? `:${issue.form}` : ""}`,
  );

describe("glossaryLocaleStatus", () => {
  it("is Missing with no row, Current when written from the English hash, else Needs update", () => {
    expect(glossaryLocaleStatus(undefined, "abc")).toBe("missing");
    expect(glossaryLocaleStatus({ sourceEnHash: "abc" }, "abc")).toBe("current");
    expect(glossaryLocaleStatus({ sourceEnHash: "old" }, "abc")).toBe("needsUpdate");
    expect(glossaryLocaleStatus({ sourceEnHash: "abc" }, null)).toBe("needsUpdate");
  });
});

describe("validateGlossaryTermDraft", () => {
  it("accepts English alone and treats a fully blank locale as absent", () => {
    const result = validateGlossaryTermDraft(draft({ en: english }), []);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it("requires an English name and definition", () => {
    expect(codes(validateGlossaryTermDraft(draft({}), []).errors)).toEqual([
      "en:nameRequired",
      "en:definitionRequired",
    ]);
  });

  it("flags a name without a definition, and forms with neither", () => {
    const result = validateGlossaryTermDraft(
      draft({ en: english, es: { name: "Batido en seco" }, fr: { forms: ["dry"] } }),
      [],
    );
    expect(codes(result.errors)).toEqual([
      "es:definitionRequired",
      "fr:nameRequired",
      "fr:definitionRequired",
    ]);
  });

  it("checks the length limits by code point", () => {
    const result = validateGlossaryTermDraft(
      draft({ en: { name: "x".repeat(61), definition: "😀".repeat(280), forms: [] } }),
      [],
    );
    expect(codes(result.errors)).toEqual(["en:nameTooLong"]);
    const long = validateGlossaryTermDraft(
      draft({ en: { name: "x", definition: "y".repeat(281), forms: ["a"] } }),
      [],
    );
    expect(codes(long.errors)).toEqual(["en:definitionTooLong"]);
  });

  it("warns when a locale with text has no forms", () => {
    const result = validateGlossaryTermDraft(
      draft({ en: english, es: { name: "Batido en seco", definition: "Agitar sin hielo." } }),
      [],
    );
    expect(result.errors).toEqual([]);
    expect(codes(result.warnings)).toEqual(["es:neverLinks"]);
  });

  it("blocks untrimmed, too long, short ja/ko/zh, and folded duplicate forms", () => {
    const result = validateGlossaryTermDraft(
      draft({
        en: { ...english, forms: [" dry", "x".repeat(41), "Dry Shake", "dry  shake"] },
        zh: { name: "干摇", definition: "不加冰先摇。", forms: ["摇"] },
      }),
      [],
    );
    expect(codes(result.errors)).toEqual([
      `en:formBad: dry`,
      `en:formBad:${"x".repeat(41)}`,
      "en:formDuplicate:dry  shake",
      "zh:formTooShort:摇",
    ]);
  });

  it("names the other term when a form is already one of its forms after folding", () => {
    const others: GlossaryOtherForm[] = [
      { termId: OTHER, termName: "Shake", locale: "en", form: "Shaken" },
      { termId: OTHER, termName: "Shake", locale: "es", form: "dry shake" },
    ];
    const result = validateGlossaryTermDraft(
      draft({ en: { ...english, forms: ["dry shake", "shaken"] } }),
      others,
    );
    expect(result.errors).toEqual([
      { code: "formTakenByOther", locale: "en", field: "form", form: "shaken", other: "Shake" },
    ]);
  });

  it("checks the slug only for a new term", () => {
    expect(
      codes(validateGlossaryTermDraft(draft({ en: english }, { slug: "" }), []).errors),
    ).toEqual(["-:slugRequired"]);
    expect(
      codes(validateGlossaryTermDraft(draft({ en: english }, { slug: "Dry shake" }), []).errors),
    ).toEqual(["-:slugFormat"]);
    expect(
      validateGlossaryTermDraft(draft({ en: english }, { slug: "dry-shake" }), []).errors,
    ).toEqual([]);
  });
});

describe("isGlossaryEnglishValid", () => {
  it("needs a name and definition within limits", () => {
    expect(isGlossaryEnglishValid(english)).toBe(true);
    expect(isGlossaryEnglishValid({ ...english, name: "  " })).toBe(false);
    expect(isGlossaryEnglishValid({ ...english, definition: "y".repeat(281) })).toBe(false);
  });
});

describe("suggestGlossarySlug", () => {
  it("lowercases, drops accents, and joins other runs with one dash", () => {
    expect(suggestGlossarySlug("Reverse dry shake")).toBe("reverse-dry-shake");
    expect(suggestGlossarySlug("  Frappé!! ")).toBe("frappe");
    expect(suggestGlossarySlug("Pour over the back of a spoon")).toBe(
      "pour-over-the-back-of-a-spoon",
    );
    expect(suggestGlossarySlug("干摇")).toBe("");
  });

  it("cuts to 60 characters without a trailing dash", () => {
    const slug = suggestGlossarySlug(`${"a".repeat(59)} b`);
    expect(slug).toBe("a".repeat(59));
  });
});

describe("toGlossarySavePayload", () => {
  it("sends English plus non blank locales, trimmed, with mark_current only for marked locales", () => {
    const payload = toGlossarySavePayload(
      draft(
        {
          en: { name: " Dry shake ", definition: "Shake first. ", forms: ["dry shake"] },
          es: { name: "Batido en seco", definition: "Agitar sin hielo.", forms: [] },
          fr: {},
        },
        { slug: "dry-shake", learnArticleId: null },
      ),
      new Set<Locale>(["es", "en"]),
    );
    expect(payload).toEqual({
      slug: "dry-shake",
      link_in_text: true,
      learn_article_id: null,
      translations: [
        {
          locale: "en",
          name: "Dry shake",
          definition: "Shake first.",
          forms: ["dry shake"],
          mark_current: false,
        },
        {
          locale: "es",
          name: "Batido en seco",
          definition: "Agitar sin hielo.",
          forms: [],
          mark_current: true,
        },
      ],
    });
  });

  it("leaves the slug out when editing", () => {
    const payload = toGlossarySavePayload(draft({ en: english }), new Set()) as Record<
      string,
      unknown
    >;
    expect("slug" in payload).toBe(false);
  });
});

describe("filterAdminGlossaryRows", () => {
  const row = (overrides: Partial<AdminGlossaryListRow>): AdminGlossaryListRow => ({
    id: TERM,
    slug: "dry-shake",
    englishName: "Dry shake",
    linkInText: true,
    updatedAt: "2026-12-07T10:00:00.123456+00:00",
    statuses: {
      es: "current",
      pt: "current",
      fr: "current",
      ru: "current",
      hi: "current",
      ja: "current",
      ko: "current",
      zh: "current",
    },
    noFormsCount: 0,
    learnArticle: { id: OTHER, title: "Shaking", category: "techniques", status: "published" },
    ...overrides,
  });
  const none = { query: "", needsUpdate: false, hidden: false, noForms: false, noReadMore: false };

  it("matches the search against the English name or slug, case insensitive", () => {
    const rows = [row({}), row({ id: OTHER, slug: "stir", englishName: "Stir" })];
    expect(filterAdminGlossaryRows(rows, { ...none, query: "DRY" }).map((r) => r.slug)).toEqual([
      "dry-shake",
    ]);
    expect(filterAdminGlossaryRows(rows, { ...none, query: "sti" }).map((r) => r.slug)).toEqual([
      "stir",
    ]);
  });

  it("combines the four filters with AND", () => {
    const stale = row({ slug: "a", statuses: { ...row({}).statuses, ja: "needsUpdate" } });
    const hidden = row({ slug: "b", linkInText: false, noFormsCount: 2 });
    const draftArticle = row({
      slug: "c",
      linkInText: false,
      learnArticle: { id: OTHER, title: "Draft", category: "techniques", status: "draft" },
    });
    const rows = [stale, hidden, draftArticle, row({ slug: "d", learnArticle: null })];
    const slugs = (f: Partial<typeof none>) =>
      filterAdminGlossaryRows(rows, { ...none, ...f }).map((r) => r.slug);
    expect(slugs({ needsUpdate: true })).toEqual(["a"]);
    expect(slugs({ hidden: true })).toEqual(["b", "c"]);
    expect(slugs({ hidden: true, noForms: true })).toEqual(["b"]);
    expect(slugs({ noReadMore: true })).toEqual(["c", "d"]);
  });
});

describe("toGlossaryWriteFailure", () => {
  it("maps each RPC error to its reason", () => {
    expect(toGlossaryWriteFailure({ code: "42501", message: "not authorized" }).reason).toBe(
      "forbidden",
    );
    expect(toGlossaryWriteFailure({ code: "P0001", message: "term changed" }).reason).toBe("stale");
    expect(toGlossaryWriteFailure({ code: "P0001", message: "something else" }).reason).toBe(
      "error",
    );
    expect(
      toGlossaryWriteFailure({
        code: "23505",
        message: 'duplicate key value violates unique constraint "glossary_terms_slug_key"',
      }),
    ).toMatchObject({ reason: "invalid", code: "slugTaken" });
    expect(
      toGlossaryWriteFailure({
        code: "23505",
        message:
          'duplicate key value violates unique constraint "glossary_term_forms_locale_form_key"',
      }),
    ).toMatchObject({ reason: "invalid", code: "formTaken" });
    expect(toGlossaryWriteFailure({ code: "22023", message: "missing en" })).toMatchObject({
      reason: "invalid",
      code: "other",
    });
  });
});

describe("saveAdminGlossaryTerm", () => {
  const rpcClient = (result: {
    data: unknown;
    error: { code?: string; message: string } | null;
  }) => {
    const rpc = vi.fn().mockResolvedValue(result);
    return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
  };

  it("passes the microsecond updated_at string through unchanged (AC-11)", async () => {
    const read = "2026-12-07T10:00:00.123456+00:00";
    const { client, rpc } = rpcClient({
      data: { id: TERM, updated_at: "2026-12-07T10:05:00.654321+00:00" },
      error: null,
    });
    const result = await saveAdminGlossaryTerm(client, {
      termId: TERM,
      expectedUpdatedAt: read,
      payload: { link_in_text: true, learn_article_id: null, translations: [] },
    });
    expect(rpc).toHaveBeenCalledWith("admin_save_glossary_term", {
      p_term: { link_in_text: true, learn_article_id: null, translations: [] },
      p_term_id: TERM,
      p_expected_updated_at: read,
    });
    expect(result).toEqual({ ok: true, id: TERM, updatedAt: "2026-12-07T10:05:00.654321+00:00" });
  });

  it("leaves the id and updated_at out on create", async () => {
    const { client, rpc } = rpcClient({ data: { id: TERM, updated_at: "t" }, error: null });
    await saveAdminGlossaryTerm(client, { termId: null, expectedUpdatedAt: null, payload: {} });
    expect(rpc).toHaveBeenCalledWith("admin_save_glossary_term", { p_term: {} });
  });

  it("returns a stale result instead of throwing", async () => {
    const { client } = rpcClient({ data: null, error: { code: "P0001", message: "term changed" } });
    const result = await saveAdminGlossaryTerm(client, {
      termId: TERM,
      expectedUpdatedAt: "t",
      payload: {},
    });
    expect(result).toMatchObject({ ok: false, reason: "stale" });
  });
});

describe("fetchAdminGlossaryTerm", () => {
  it("returns not_found for a malformed id without a read", async () => {
    const from = vi.fn();
    const client = { from } as unknown as SupabaseClient<Database>;
    expect(await fetchAdminGlossaryTerm(client, "nope")).toMatchObject({
      ok: false,
      reason: "not_found",
    });
    expect(from).not.toHaveBeenCalled();
  });
});

describe("glossaryDraftFromTerm", () => {
  it("fills stored locales and leaves the rest blank, with no slug", () => {
    const result = glossaryDraftFromTerm({
      id: TERM,
      slug: "dry-shake",
      linkInText: false,
      learnArticleId: OTHER,
      createdAt: "c",
      updatedAt: "u",
      translations: {
        en: { ...english, contentHash: "h", sourceEnHash: null },
      },
    });
    expect(result.slug).toBeNull();
    expect(result.linkInText).toBe(false);
    expect(result.learnArticleId).toBe(OTHER);
    expect(result.locales.en).toEqual(english);
    expect(result.locales.ja).toEqual({ name: "", definition: "", forms: [] });
  });
});

describe("fetchAllRows", () => {
  it("reads page after page until a short page", async () => {
    const pages = [[1, 2], [3, 4], [5]];
    const page = vi.fn((from: number) =>
      Promise.resolve({ data: pages[from / 2] ?? [], error: null }),
    );
    expect(await fetchAllRows(page, 2)).toEqual({ ok: true, rows: [1, 2, 3, 4, 5] });
    expect(page).toHaveBeenCalledTimes(3);
  });

  it("stops on the first error and returns it", async () => {
    const page = vi.fn(() => Promise.resolve({ data: null, error: { message: "boom" } }));
    expect(await fetchAllRows(page, 2)).toEqual({ ok: false, message: "boom" });
  });
});

describe("pickGlossaryDraftRecipes", () => {
  const recipe = (id: string, name: string, instructions: string) => ({ id, name, instructions });

  it("keeps recipes where one English form matches alone, by name then id, first 6", () => {
    const recipes = [
      recipe("b", "Sour", "Dry shake, then shake."),
      recipe("a", "Sour", "Dry-shake hard."),
      recipe("c", "Alpha", "Stir."),
      recipe("d", "Fizz", "Dry shaken egg white."),
      ...Array.from({ length: 6 }, (_, i) => recipe(`z${i}`, `Zz ${i}`, "Dry shake.")),
    ];
    expect(pickGlossaryDraftRecipes(recipes, ["dry shake", "dry-shake"]).map((r) => r.id)).toEqual([
      "a",
      "b",
      "z0",
      "z1",
      "z2",
      "z3",
    ]);
  });

  it("picks nothing without English forms", () => {
    expect(pickGlossaryDraftRecipes([recipe("a", "A", "Dry shake.")], [])).toEqual([]);
  });
});

describe("cutGlossarySample", () => {
  it("keeps the first 4,000 characters by code point", () => {
    expect([...cutGlossarySample("😀".repeat(4100))]).toHaveLength(4000);
    expect(cutGlossarySample("short")).toBe("short");
  });
});
