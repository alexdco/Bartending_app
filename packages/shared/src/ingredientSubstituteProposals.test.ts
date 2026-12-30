import { describe, expect, it } from "vitest";
import {
  buildSubstituteNoteTranslationsSql,
  buildSubstitutesApplySql,
  sanitizeProposedSubstitutes,
  substituteProposeTarget,
  substituteRanks,
  topUsedSubstituteTargets,
  validateSubstituteReviewFile,
  withCurrentSubstitutes,
  type SubstituteReviewEntry,
} from "./ingredientSubstituteProposals";

const LIME = "00000000-0000-4000-8000-000000000001";
const LEMON = "00000000-0000-4000-8000-000000000002";
const AGAVE = "00000000-0000-4000-8000-000000000003";
const GIN = "00000000-0000-4000-8000-000000000004";
const VODKA = "00000000-0000-4000-8000-000000000005";
const NA_GIN = "00000000-0000-4000-8000-000000000006";
const TONIC = "00000000-0000-4000-8000-000000000007";
const UNCLASSIFIED = "00000000-0000-4000-8000-000000000008";
const UNKNOWN = "00000000-0000-4000-8000-000000000009";
const known = new Map<string, string | null>([
  [LIME, "citrus"],
  [LEMON, "citrus"],
  [AGAVE, "other"],
  [GIN, "spirit"],
  [VODKA, "spirit"],
  [NA_GIN, "other"],
  [TONIC, "other"],
  [UNCLASSIFIED, null],
]);
const sub = (id: string, ratio = 1, note: string | null = null) => ({
  id,
  name: id,
  ratio,
  note,
});

function entry(overrides: Partial<SubstituteReviewEntry> = {}): SubstituteReviewEntry {
  return {
    id: LIME,
    name: "Lime Juice",
    category: "citrus",
    reviewed: true,
    substitutes: [{ id: LEMON, name: "Lemon Juice", ratio: 1, note: "  Less sharp  " }],
    ...overrides,
  };
}

describe("validateSubstituteReviewFile (AC-13)", () => {
  it("keeps reviewed entries with rank from order and trimmed notes, listing the rest", () => {
    const result = validateSubstituteReviewFile(
      [entry(), entry({ id: LEMON, name: "Lemon Juice", reviewed: false })],
      known,
    );
    expect(result).toEqual({
      ok: true,
      entries: [
        {
          ingredientId: LIME,
          name: "Lime Juice",
          substitutes: [{ substituteIngredientId: LEMON, rank: 1, ratio: 1, note: "Less sharp" }],
        },
      ],
      unreviewed: ["Lemon Juice"],
    });
  });

  it("turns a blank note into no note and rounds the ratio", () => {
    const result = validateSubstituteReviewFile(
      [entry({ substitutes: [{ id: LEMON, name: "Lemon Juice", ratio: 0.666, note: "   " }] })],
      known,
    );
    expect(result.ok && result.entries[0]?.substitutes[0]).toMatchObject({
      ratio: 0.67,
      note: null,
    });
  });

  it("rejects the whole file when a reviewed entry breaks a DB rule (AC-15)", () => {
    const result = validateSubstituteReviewFile(
      [
        entry({
          substitutes: [
            sub(LIME),
            sub(LEMON, 4.5),
            sub(LEMON),
            sub(UNKNOWN),
            sub(AGAVE, 1, "x".repeat(121)),
            sub(AGAVE),
          ],
        }),
      ],
      known,
    );
    expect(result.ok).toBe(false);
    const errors = result.ok ? [] : result.errors.join("\n");
    expect(errors).toContain("at most 5 allowed");
    expect(errors).toContain("for itself");
    expect(errors).toContain("outside 0.25 to 4");
    expect(errors).toContain("listed twice");
    expect(errors).toContain("not an ingredient in the catalog");
    expect(errors).toContain("at most 120 allowed");
  });

  it("does not check entries you have not reviewed yet", () => {
    const result = validateSubstituteReviewFile(
      [entry({ reviewed: false, substitutes: [{ id: LIME, name: "x", ratio: 9, note: null }] })],
      known,
    );
    expect(result).toMatchObject({ ok: true, entries: [], unreviewed: ["Lime Juice"] });
  });

  it("rejects a repeated ingredient and a malformed file", () => {
    expect(validateSubstituteReviewFile([entry(), entry()], known).ok).toBe(false);
    expect(validateSubstituteReviewFile([{ id: "nope" }], known).ok).toBe(false);
  });

  it("ranks an alcoholic ingredient's bar swaps 1 to 5 and non alcoholic swaps 6 to 8 (spec 0076 AC-13, AC-17)", () => {
    const result = validateSubstituteReviewFile(
      [
        entry({
          id: GIN,
          name: "Gin",
          category: "spirit",
          substitutes: [sub(NA_GIN), sub(VODKA), sub(TONIC, 2)],
        }),
      ],
      known,
    );
    expect(result.ok && result.entries[0]?.substitutes).toEqual([
      { substituteIngredientId: VODKA, rank: 1, ratio: 1, note: null },
      { substituteIngredientId: NA_GIN, rank: 6, ratio: 1, note: null },
      { substituteIngredientId: TONIC, rank: 7, ratio: 2, note: null },
    ]);
  });

  it("takes categories from the catalog, not the file, and treats unclassified as alcoholic", () => {
    // The file claims citrus, but the catalog says spirit, so the split applies.
    const gin = validateSubstituteReviewFile(
      [entry({ id: GIN, name: "Gin", category: "citrus", substitutes: [sub(NA_GIN)] })],
      known,
    );
    expect(gin.ok && gin.entries[0]?.substitutes[0]?.rank).toBe(6);
    // An unclassified substitute counts as alcoholic: a bar swap, never a mocktail swap.
    const unclassified = validateSubstituteReviewFile(
      [entry({ id: GIN, name: "Gin", substitutes: [sub(UNCLASSIFIED)] })],
      known,
    );
    expect(unclassified.ok && unclassified.entries[0]?.substitutes[0]?.rank).toBe(1);
  });

  it("rejects more than 3 non alcoholic swaps, and any alcoholic swap for a non alcoholic ingredient", () => {
    const tooMany = validateSubstituteReviewFile(
      [
        entry({
          id: GIN,
          name: "Gin",
          substitutes: [sub(NA_GIN), sub(TONIC), sub(LIME), sub(LEMON)],
        }),
      ],
      known,
    );
    expect(tooMany.ok ? "" : tooMany.errors.join("\n")).toContain(
      "4 non alcoholic substitutes, at most 3 allowed",
    );
    const alcoholicForLime = validateSubstituteReviewFile(
      [entry({ substitutes: [sub(LEMON), sub(GIN)] })],
      known,
    );
    expect(alcoholicForLime.ok ? "" : alcoholicForLime.errors.join("\n")).toContain(
      "1 alcoholic substitutes for a non alcoholic ingredient",
    );
  });
});

describe("substituteRanks", () => {
  it("splits only for an alcoholic ingredient", () => {
    expect(substituteRanks("spirit", ["other", "liqueur", "citrus", "spirit"])).toEqual([
      6, 1, 7, 2,
    ]);
    expect(substituteRanks(null, ["other"])).toEqual([6]);
    expect(substituteRanks("citrus", ["citrus", "other"])).toEqual([1, 2]);
  });
});

describe("sanitizeProposedSubstitutes", () => {
  const catalog = new Map(
    [
      { id: LIME, name: "Lime Juice", category: "citrus" },
      { id: LEMON, name: "Lemon Juice", category: "citrus" },
      { id: AGAVE, name: "Agave Syrup", category: "other" },
      { id: GIN, name: "Gin", category: "spirit" },
      { id: VODKA, name: "Vodka", category: "spirit" },
      { id: NA_GIN, name: "Non alcoholic gin", category: "other" },
      { id: TONIC, name: "Tonic Water", category: "other" },
    ].map((ingredient) => [ingredient.id, ingredient]),
  );
  const lime = { id: LIME, category: "citrus" };

  it("keeps bar swaps first, then up to 3 non alcoholic swaps, for an alcoholic ingredient", () => {
    const picks = [NA_GIN, VODKA, TONIC, LIME, LEMON, AGAVE].map((id) => ({
      id,
      ratio: 1,
      note: null,
    }));
    expect(
      sanitizeProposedSubstitutes({ id: GIN, category: "spirit" }, picks, catalog).map(
        (pick) => pick.id,
      ),
    ).toEqual([VODKA, NA_GIN, TONIC, LIME]);
  });

  it("drops alcoholic picks for a non alcoholic ingredient", () => {
    expect(
      sanitizeProposedSubstitutes(
        lime,
        [
          { id: GIN, ratio: 1, note: null },
          { id: LEMON, ratio: 1, note: null },
        ],
        catalog,
      ).map((pick) => pick.id),
    ).toEqual([LEMON]);
  });

  it("drops self, unknown, repeated, and out of range picks, and fills names", () => {
    expect(
      sanitizeProposedSubstitutes(
        lime,
        [
          { id: LIME, ratio: 1, note: null },
          { id: UNKNOWN, ratio: 1, note: null },
          { id: LEMON, ratio: 1.004, note: " Fine " },
          { id: LEMON, ratio: 2, note: null },
          { id: AGAVE, ratio: 5, note: null },
        ],
        catalog,
      ),
    ).toEqual([{ id: LEMON, name: "Lemon Juice", ratio: 1, note: "Fine" }]);
  });

  it("clears an over long note so you write your own", () => {
    expect(
      sanitizeProposedSubstitutes(
        lime,
        [{ id: LEMON, ratio: 1, note: "y".repeat(130) }],
        catalog,
      )[0]?.note,
    ).toBeNull();
  });
});

describe("buildSubstitutesApplySql (AC-13)", () => {
  it("deletes, inserts, and stamps each ingredient in one transaction", () => {
    const sql = buildSubstitutesApplySql([
      {
        ingredientId: LIME,
        name: "Lime Juice",
        substitutes: [
          { substituteIngredientId: LEMON, rank: 1, ratio: 1, note: "Bartender's pick" },
          { substituteIngredientId: AGAVE, rank: 2, ratio: 0.5, note: null },
        ],
      },
      { ingredientId: AGAVE, name: "Agave Syrup", substitutes: [] },
    ]);
    expect(sql.startsWith("-- Generated")).toBe(true);
    expect(sql).toContain("begin;");
    expect(sql.trimEnd().endsWith("commit;")).toBe(true);
    expect(sql).toContain(
      `delete from public.ingredient_substitutes where ingredient_id = '${LIME}';`,
    );
    expect(sql).toContain(`('${LIME}', '${LEMON}', 1, 1.00, 'Bartender''s pick')`);
    expect(sql).toContain(`('${LIME}', '${AGAVE}', 2, 0.50, null)`);
    // Zero swaps: no insert, but the ingredient is still stamped as reviewed.
    const agaveBlock = sql.slice(sql.indexOf("-- Agave Syrup"));
    expect(agaveBlock).not.toContain("insert into");
    expect(agaveBlock).toContain(
      `update public.ingredients set substitutes_reviewed_at = now(), substitutes_source = 'script' where id = '${AGAVE}';`,
    );
  });
});

describe("buildSubstituteNoteTranslationsSql (AC-14)", () => {
  it("upserts each note only while its swap keeps the same note hash", () => {
    const sql = buildSubstituteNoteTranslationsSql([
      {
        ingredientId: LIME,
        substituteIngredientId: LEMON,
        locale: "fr",
        note: "Un peu moins vif, c'est bien",
        sourceNoteHash: "abc",
      },
    ]);
    expect(sql).toContain(
      `('${LIME}'::uuid, '${LEMON}'::uuid, 'fr', 'Un peu moins vif, c''est bien', 'abc')`,
    );
    expect(sql).toContain("and s.note_hash = v.source_note_hash");
    expect(sql).toContain(
      "on conflict (ingredient_id, substitute_ingredient_id, locale) do update",
    );
    expect(sql.trimEnd().endsWith("commit;")).toBe(true);
  });
});

describe("apply SQL admin guard (spec 0087 AC-11)", () => {
  const entries = [
    { ingredientId: LIME, name: "Lime Juice", substitutes: [] },
    { ingredientId: AGAVE, name: "Agave Syrup", substitutes: [] },
  ];

  it("locks the listed ingredients and refuses admin edits right after begin, before any delete", () => {
    const sql = buildSubstitutesApplySql(entries);
    const begin = sql.indexOf("begin;");
    const guard = sql.indexOf("do $guard$");
    expect(guard).toBeGreaterThan(begin);
    expect(guard).toBeLessThan(sql.indexOf("delete from"));
    expect(sql).toContain(
      `perform 1 from public.ingredients where id in ('${LIME}', '${AGAVE}') for update;`,
    );
    expect(sql).toContain("substitutes_source = 'admin'");
    expect(sql).toContain(
      "raise exception 'apply blocked: admin edited ingredients: %; regenerate or pass --include-admin', v_names;",
    );
  });

  it("leaves the guard out with includeAdmin", () => {
    const sql = buildSubstitutesApplySql(entries, { includeAdmin: true });
    expect(sql).not.toContain("$guard$");
    expect(sql).toContain("substitutes_source = 'script'");
  });
});

describe("substituteProposeTarget (spec 0087 AC-11)", () => {
  const row = (reviewed: boolean, source: string | null, staple = false) => ({
    is_staple: staple,
    substitutes_reviewed_at: reviewed ? "2026-12-01T00:00:00Z" : null,
    substitutes_source: source,
  });
  const plain = { all: false, includeAdmin: false };
  const all = { all: true, includeAdmin: false };
  const allAdmin = { all: true, includeAdmin: true };

  it("never asks about staples", () => {
    expect(substituteProposeTarget(row(false, null, true), allAdmin)).toBe("skip");
  });

  it("by default asks only about not reviewed ingredients", () => {
    expect(substituteProposeTarget(row(false, null), plain)).toBe("target");
    expect(substituteProposeTarget(row(true, "script"), plain)).toBe("skip");
    expect(substituteProposeTarget(row(true, "admin"), plain)).toBe("skip");
  });

  it("with --all skips admin edits unless --include-admin", () => {
    expect(substituteProposeTarget(row(true, "script"), all)).toBe("target");
    expect(substituteProposeTarget(row(true, "admin"), all)).toBe("admin_skipped");
    expect(substituteProposeTarget(row(true, "admin"), allAdmin)).toBe("target");
  });
});

describe("withCurrentSubstitutes (spec 0087 AC-11)", () => {
  it("adds the stored swaps to admin edited entries only, and the file still validates", () => {
    const current = [{ id: LEMON, name: "Lemon Juice", rank: 1, ratio: 0.75, note: "Admin note" }];
    const result = withCurrentSubstitutes(
      [entry(), entry({ id: AGAVE, name: "Agave Syrup", category: "other" })],
      new Map([[LIME, current]]),
    );
    expect(result[0]?.current).toEqual(current);
    expect(result[1]).not.toHaveProperty("current");
    expect(validateSubstituteReviewFile(result, known).ok).toBe(true);
  });
});

describe("topUsedSubstituteTargets (spec 0111 AC-12)", () => {
  const row = (
    id: string,
    overrides: Partial<{
      is_staple: boolean;
      substitutes_reviewed_at: string | null;
      substitutes_source: string | null;
    }> = {},
  ) => ({
    id,
    name: id,
    is_staple: false,
    substitutes_reviewed_at: null,
    substitutes_source: null,
    ...overrides,
  });
  const uses = (ingredient: string, ...recipes: string[]) =>
    recipes.map((recipe) => ({ recipe_id: recipe, ingredient_id: ingredient }));

  it("drops staples, reviewed, and admin edited ingredients before ranking", () => {
    const rows = [
      row("Ice", { is_staple: true }),
      row("Lime", { substitutes_reviewed_at: "2026-01-01" }),
      row("Orgeat", { substitutes_source: "admin" }),
      row("Mint"),
    ];
    const usage = [
      ...uses("Ice", "r1", "r2", "r3"),
      ...uses("Lime", "r1", "r2", "r3"),
      ...uses("Orgeat", "r1", "r2"),
      ...uses("Mint", "r1"),
    ];
    expect(topUsedSubstituteTargets(rows, usage, 5).map((r) => r.id)).toEqual(["Mint"]);
  });

  it("ranks by distinct recipes, breaks ties by name, and keeps n", () => {
    const rows = [
      row("Soda"),
      row("Bitters"),
      row("Mint"),
      row("Cream"),
      row("Egg"),
      row("Unused"),
    ];
    const usage = [
      // One recipe listing Soda twice still counts once.
      ...uses("Soda", "r1", "r1", "r2"),
      ...uses("Bitters", "r1", "r2", "r3"),
      ...uses("Mint", "r4", "r5"),
      ...uses("Cream", "r6", "r7"),
      ...uses("Egg", "r8"),
    ];
    expect(topUsedSubstituteTargets(rows, usage, 4).map((r) => r.id)).toEqual([
      "Bitters",
      "Cream",
      "Mint",
      "Soda",
    ]);
    expect(
      topUsedSubstituteTargets(rows, usage, 10)
        .map((r) => r.id)
        .at(-1),
    ).toBe("Unused");
  });
});
