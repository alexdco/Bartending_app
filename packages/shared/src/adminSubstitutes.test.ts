import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import {
  clearAdminSubstitutesReview,
  fetchAdminSubstituteDetail,
  fetchAdminSubstituteList,
  fetchSubstituteCandidates,
  placeSubstitute,
  substituteCandidateBlock,
  saveAdminSubstitutes,
  sectionSubstitutes,
  validateSubstituteList,
  type SubstituteListEntry,
} from "./adminSubstitutes";
import type { Database } from "./database.types";

const GIN = "00000000-0000-4000-8000-000000000001";
const LIME = "00000000-0000-4000-8000-000000000002";

const entry = (
  id: string,
  category: string | null,
  overrides: Partial<SubstituteListEntry> = {},
): SubstituteListEntry => ({
  substituteIngredientId: id,
  category,
  ratio: 1,
  note: null,
  ...overrides,
});

describe("validateSubstituteList", () => {
  it("ranks a non alcoholic ingredient's swaps 1 to n, trimming notes and rounding ratios", () => {
    expect(
      validateSubstituteList({
        ingredientId: LIME,
        ingredientCategory: "citrus",
        swaps: [
          entry("a", "citrus", { note: "  Brighter  ", ratio: 0.333 }),
          entry("b", "other", { note: "   " }),
        ],
      }),
    ).toEqual({
      ok: true,
      ranked: [
        { substituteIngredientId: "a", rank: 1, ratio: 0.33, note: "Brighter" },
        { substituteIngredientId: "b", rank: 2, ratio: 1, note: null },
      ],
    });
  });

  it("ranks an alcoholic ingredient's bar swaps from 1 and non alcoholic swaps from 6", () => {
    const result = validateSubstituteList({
      ingredientId: GIN,
      ingredientCategory: "spirit",
      swaps: [
        entry("a", "spirit"),
        entry("b", "liqueur"),
        entry("c", "other"),
        entry("d", "citrus"),
      ],
    });
    expect(result.ok && result.ranked.map((swap) => swap.rank)).toEqual([1, 2, 6, 7]);
  });

  it("counts a null category substitute as a bar swap on an alcoholic ingredient", () => {
    const result = validateSubstituteList({
      ingredientId: GIN,
      ingredientCategory: "spirit",
      swaps: [entry("a", null)],
    });
    expect(result.ok && result.ranked[0]?.rank).toBe(1);
  });

  it("allows an empty list", () => {
    expect(
      validateSubstituteList({ ingredientId: GIN, ingredientCategory: "spirit", swaps: [] }),
    ).toEqual({
      ok: true,
      ranked: [],
    });
  });

  it("reports self, duplicate, alcoholic, and not set problems per row", () => {
    expect(
      validateSubstituteList({
        ingredientId: LIME,
        ingredientCategory: "citrus",
        swaps: [
          entry(LIME, "citrus"),
          entry("a", "other"),
          entry("a", "other"),
          entry("b", "spirit"),
          entry("c", null),
        ],
      }),
    ).toEqual({
      ok: false,
      errors: [
        { index: 0, reason: "self" },
        { index: 2, reason: "duplicate" },
        { index: 3, reason: "alcoholic_for_non_alcoholic" },
        { index: 4, reason: "category_not_set" },
      ],
    });
  });

  it("reports full sections: bar past 5, non alcoholic past 3, a plain list past 5", () => {
    const bar = ["a", "b", "c", "d", "e", "f"].map((id) => entry(id, "spirit"));
    const na = ["g", "h", "i", "j"].map((id) => entry(id, "other"));
    expect(
      validateSubstituteList({
        ingredientId: GIN,
        ingredientCategory: "spirit",
        swaps: [...bar, ...na],
      }),
    ).toEqual({
      ok: false,
      errors: [
        { index: 5, reason: "bar_full" },
        { index: 9, reason: "na_full" },
      ],
    });
    expect(
      validateSubstituteList({
        ingredientId: LIME,
        ingredientCategory: "citrus",
        swaps: ["a", "b", "c", "d", "e", "f"].map((id) => entry(id, "other")),
      }),
    ).toEqual({ ok: false, errors: [{ index: 5, reason: "full" }] });
  });

  it("reports a ratio out of range after rounding and a note over 120 after trimming", () => {
    expect(
      validateSubstituteList({
        ingredientId: LIME,
        ingredientCategory: "citrus",
        swaps: [
          entry("a", "other", { ratio: 0.244 }),
          entry("b", "other", { ratio: 4.004 }),
          entry("c", "other", { note: ` ${"x".repeat(120)} ` }),
          entry("d", "other", { note: "x".repeat(121) }),
          entry("e", "other", { ratio: Number.NaN }),
        ],
      }),
    ).toEqual({
      ok: false,
      errors: [
        { index: 0, reason: "ratio_range" },
        { index: 3, reason: "note_length" },
        { index: 4, reason: "ratio_range" },
      ],
    });
  });
});

function rpcClient(result: { data: unknown; error: { message: string } | null }) {
  const rpc = vi.fn().mockResolvedValue(result);
  return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
}

describe("fetchAdminSubstituteList", () => {
  const filters = {
    query: "  lime ",
    notReviewed: true,
    usedLive: false,
    translationsPending: false,
    missingNa: true,
    doesntFit: false,
    page: 2,
  };

  it("passes every filter and maps rows with the window total", async () => {
    const { client, rpc } = rpcClient({
      data: [
        {
          id: LIME,
          name: "Lime",
          category: "citrus",
          bar_count: 2,
          na_count: 0,
          reviewed_at: "2026-12-01T00:00:00Z",
          source: "admin",
          translations_pending: true,
          doesnt_fit: false,
          total_count: 101,
        },
      ],
      error: null,
    });
    const result = await fetchAdminSubstituteList(client, filters);
    expect(rpc).toHaveBeenCalledWith("admin_list_ingredient_substitutes", {
      p_query: "lime",
      p_not_reviewed: true,
      p_used_live: false,
      p_translations_pending: false,
      p_missing_na: true,
      p_doesnt_fit: false,
      p_page: 2,
    });
    expect(result).toEqual({
      ok: true,
      total: 101,
      rows: [
        {
          id: LIME,
          name: "Lime",
          category: "citrus",
          barCount: 2,
          naCount: 0,
          reviewedAt: "2026-12-01T00:00:00Z",
          source: "admin",
          translationsPending: true,
          doesntFit: false,
        },
      ],
    });
  });

  it("leaves out a blank query and returns a total of 0 past the end", async () => {
    const { client, rpc } = rpcClient({ data: [], error: null });
    expect(await fetchAdminSubstituteList(client, { ...filters, query: "   " })).toEqual({
      ok: true,
      total: 0,
      rows: [],
    });
    expect(rpc.mock.calls[0]?.[1]).not.toHaveProperty("p_query");
  });

  it("returns the error message instead of throwing", async () => {
    const { client } = rpcClient({ data: null, error: { message: "not authorized" } });
    expect(await fetchAdminSubstituteList(client, filters)).toEqual({
      ok: false,
      message: "not authorized",
    });
  });
});

describe("saveAdminSubstitutes and clearAdminSubstitutesReview", () => {
  it("sends the ranked list as snake case json", async () => {
    const { client, rpc } = rpcClient({ data: null, error: null });
    expect(
      await saveAdminSubstitutes(client, GIN, [
        { substituteIngredientId: "a", rank: 1, ratio: 0.75, note: "Drier" },
        { substituteIngredientId: "b", rank: 6, ratio: 1, note: null },
      ]),
    ).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("admin_set_ingredient_substitutes", {
      p_ingredient_id: GIN,
      p_swaps: [
        { substitute_ingredient_id: "a", rank: 1, ratio: 0.75, note: "Drier" },
        { substitute_ingredient_id: "b", rank: 6, ratio: 1, note: null },
      ],
    });
  });

  it("returns a save error message", async () => {
    const { client } = rpcClient({ data: null, error: { message: "ranks break placement rule" } });
    expect(await saveAdminSubstitutes(client, GIN, [])).toEqual({
      ok: false,
      message: "ranks break placement rule",
    });
  });

  it("clears the review through its RPC", async () => {
    const { client, rpc } = rpcClient({ data: null, error: null });
    expect(await clearAdminSubstitutesReview(client, GIN)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("admin_clear_ingredient_substitutes_review", {
      p_ingredient_id: GIN,
    });
  });

  it("turns a thrown request into an error result", async () => {
    const rpc = vi.fn().mockRejectedValue(new Error("offline"));
    const client = { rpc } as unknown as SupabaseClient<Database>;
    expect(await clearAdminSubstitutesReview(client, GIN)).toEqual({
      ok: false,
      message: "offline",
    });
  });
});

describe("fetchSubstituteCandidates", () => {
  it("reads 1000 row pages until a short page", async () => {
    const pages = [
      Array.from({ length: 1000 }, (_, i) => ({
        id: `id${i}`,
        name: `N${i}`,
        category: null,
        allergens: null,
      })),
      [{ id: "last", name: "Zest", category: "citrus", allergens: ["milk", "bogus"] }],
    ];
    const range = vi.fn((from: number) =>
      Promise.resolve({ data: pages[from / 1000], error: null }),
    );
    const builder = { select: () => builder, order: () => builder, range };
    const client = { from: () => builder } as unknown as SupabaseClient<Database>;
    const result = await fetchSubstituteCandidates(client);
    expect(range.mock.calls).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(result.ok && result.items.length).toBe(1001);
    expect(result.ok && result.items[1000]).toEqual({
      id: "last",
      name: "Zest",
      category: "citrus",
      allergens: ["milk"],
    });
  });
});

describe("placeSubstitute and sectionSubstitutes", () => {
  const swap = (id: string, rank: number, category: string | null) => ({ id, rank, category });

  it("places by the ingredient's and the substitute's current category", () => {
    expect(placeSubstitute("spirit", "liqueur")).toEqual({ section: "bar" });
    expect(placeSubstitute("spirit", null)).toEqual({ section: "bar" });
    expect(placeSubstitute("spirit", "other")).toEqual({ section: "na" });
    expect(placeSubstitute(null, "citrus")).toEqual({ section: "na" });
    expect(placeSubstitute("citrus", "other")).toEqual({ section: "bar" });
    expect(placeSubstitute("citrus", "spirit")).toEqual({
      section: "doesnt_fit",
      reason: "alcoholic",
    });
    expect(placeSubstitute("citrus", null)).toEqual({
      section: "doesnt_fit",
      reason: "category_not_set",
    });
  });

  it("keeps rank order when nothing moved", () => {
    const result = sectionSubstitutes("spirit", [
      swap("c", 6, "other"),
      swap("b", 2, "spirit"),
      swap("a", 1, "spirit"),
    ]);
    expect(result.bar.map((row) => row.id)).toEqual(["a", "b"]);
    expect(result.na.map((row) => row.id)).toEqual(["c"]);
    expect(result.moved).toBe(false);
    expect(result.doesntFit).toEqual([]);
  });

  it("appends a reclassified row to its new section in old rank order and flags the move", () => {
    const result = sectionSubstitutes("spirit", [
      swap("a", 1, "other"),
      swap("b", 2, "spirit"),
      swap("c", 3, "citrus"),
      swap("d", 6, "other"),
      swap("e", 7, "liqueur"),
    ]);
    expect(result.bar.map((row) => row.id)).toEqual(["b", "e"]);
    expect(result.na.map((row) => row.id)).toEqual(["d", "a", "c"]);
    expect(result.moved).toBe(true);
  });

  it("lists rows that no longer fit a non alcoholic ingredient with their reason", () => {
    const result = sectionSubstitutes("citrus", [
      swap("a", 1, "other"),
      swap("b", 2, "spirit"),
      swap("c", 3, null),
    ]);
    expect(result.bar.map((row) => row.id)).toEqual(["a"]);
    expect(result.doesntFit.map((row) => [row.item.id, row.reason])).toEqual([
      ["b", "alcoholic"],
      ["c", "category_not_set"],
    ]);
    expect(result.moved).toBe(false);
  });
});

describe("substituteCandidateBlock", () => {
  const block = (
    ingredientCategory: string | null,
    candidateCategory: string | null,
    barCount = 0,
    naCount = 0,
  ) => substituteCandidateBlock({ ingredientCategory, candidateCategory, barCount, naCount });

  it("blocks a candidate with no category for any ingredient", () => {
    expect(block("spirit", null)).toBe("category_not_set");
    expect(block("citrus", null)).toBe("category_not_set");
  });

  it("blocks an alcoholic candidate for a non alcoholic ingredient", () => {
    expect(block("citrus", "liqueur")).toBe("alcoholic");
  });

  it("blocks by the section the candidate would land in", () => {
    expect(block("spirit", "spirit", 4, 3)).toBeNull();
    expect(block("spirit", "spirit", 5, 0)).toBe("bar_full");
    expect(block("spirit", "other", 5, 2)).toBeNull();
    expect(block("spirit", "other", 0, 3)).toBe("na_full");
    expect(block("citrus", "other", 4)).toBeNull();
    expect(block("citrus", "other", 5)).toBe("full");
  });
});

describe("fetchAdminSubstituteDetail", () => {
  type Result = { data?: unknown; error?: { message: string } | null; count?: number | null };

  // Each table answers with its own canned result; the chain methods record
  // their calls and the builder resolves like a PostgREST query.
  const detailClient = (results: Record<string, Result>) => {
    const calls: { table: string; method: string; args: unknown[] }[] = [];
    const builder = (table: string) => {
      const result = { data: null, error: null, ...results[table] };
      const chain: Record<string, unknown> = {
        then: (resolve: (value: Result) => unknown) => Promise.resolve(result).then(resolve),
      };
      for (const method of ["select", "eq", "neq", "order", "maybeSingle"]) {
        chain[method] = (...args: unknown[]) => {
          calls.push({ table, method, args });
          return chain;
        };
      }
      return chain;
    };
    const from = vi.fn((table: string) => builder(table));
    return { client: { from } as unknown as SupabaseClient<Database>, from, calls };
  };

  const ginRow = {
    id: GIN,
    name: "Gin",
    category: "spirit",
    allergens: [],
    substitutes_reviewed_at: "2026-12-29T00:00:00Z",
    substitutes_source: "admin",
  };
  const swapRow = (overrides: Record<string, unknown> = {}) => ({
    substitute_ingredient_id: LIME,
    rank: 6,
    ratio: "0.75",
    note: "Look for a juniper forward bottle",
    note_hash: "hash-now",
    substitute: { name: "Non alcoholic gin", category: "other", allergens: null },
    ingredient_substitute_translations: [
      { locale: "es", source_note_hash: "hash-now" },
      { locale: "fr", source_note_hash: "hash-now" },
      { locale: "ja", source_note_hash: "hash-old" },
    ],
    ...overrides,
  });

  // covers: AC-3, AC-4
  it("maps the ingredient, its swaps in rank order, and the translation total", async () => {
    const { client, calls } = detailClient({
      ingredients: { data: ginRow },
      ingredient_substitutes: { data: [swapRow()] },
      supported_locales: { count: 8 },
    });

    const result = await fetchAdminSubstituteDetail(client, GIN);

    expect(result).toEqual({
      ok: true,
      ingredient: {
        id: GIN,
        name: "Gin",
        category: "spirit",
        allergens: [],
        reviewedAt: "2026-12-29T00:00:00Z",
        source: "admin",
      },
      swaps: [
        {
          substituteIngredientId: LIME,
          name: "Non alcoholic gin",
          category: "other",
          allergens: null,
          rank: 6,
          ratio: 0.75,
          note: "Look for a juniper forward bottle",
          noteHash: "hash-now",
          currentTranslationCount: 2,
        },
      ],
      translationLocaleCount: 8,
    });
    expect(calls).toContainEqual({
      table: "ingredient_substitutes",
      method: "order",
      args: ["rank"],
    });
    expect(calls).toContainEqual({
      table: "supported_locales",
      method: "neq",
      args: ["code", "en"],
    });
  });

  // covers: AC-4 (a row with no note shows no translation status)
  it("counts no current translations for a swap without a note", async () => {
    const { client } = detailClient({
      ingredients: { data: ginRow },
      ingredient_substitutes: { data: [swapRow({ note: null, note_hash: null })] },
      supported_locales: { count: 8 },
    });

    const result = await fetchAdminSubstituteDetail(client, GIN);

    expect(result.ok && result.swaps[0]?.currentTranslationCount).toBe(0);
  });

  // covers: AC-10 (null source and review date read as not reviewed)
  it("reads a not reviewed ingredient with a null source", async () => {
    const { client } = detailClient({
      ingredients: { data: { ...ginRow, substitutes_reviewed_at: null, substitutes_source: null } },
      ingredient_substitutes: { data: [] },
      supported_locales: { count: 8 },
    });

    const result = await fetchAdminSubstituteDetail(client, GIN);

    expect(result.ok && result.ingredient).toMatchObject({ reviewedAt: null, source: null });
    expect(result.ok && result.swaps).toEqual([]);
  });

  // covers: AC-3 (a malformed id is not found without a request)
  it("returns not found for a malformed id without querying", async () => {
    const { client, from } = detailClient({});

    const result = await fetchAdminSubstituteDetail(client, "not-a-uuid");

    expect(result).toEqual({ ok: false, reason: "not_found", message: "not found" });
    expect(from).not.toHaveBeenCalled();
  });

  // covers: AC-3 (an unknown id is not found)
  it("returns not found when no ingredient row exists", async () => {
    const { client } = detailClient({
      ingredients: { data: null },
      ingredient_substitutes: { data: [] },
      supported_locales: { count: 8 },
    });

    const result = await fetchAdminSubstituteDetail(client, GIN);

    expect(result).toEqual({ ok: false, reason: "not_found", message: "not found" });
  });

  it("returns an error result when any of the three reads fails", async () => {
    const { client } = detailClient({
      ingredients: { data: ginRow },
      ingredient_substitutes: { error: { message: "permission denied" } },
      supported_locales: { count: 8 },
    });

    const result = await fetchAdminSubstituteDetail(client, GIN);

    expect(result).toEqual({ ok: false, reason: "error", message: "permission denied" });
  });

  it("turns a thrown request into an error result instead of throwing", async () => {
    const client = {
      from: () => {
        throw new Error("network down");
      },
    } as unknown as SupabaseClient<Database>;

    const result = await fetchAdminSubstituteDetail(client, GIN);

    expect(result).toMatchObject({ ok: false, reason: "error" });
  });
});
