import { createHash } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import {
  CLASSIFICATION_INSTRUCTIONS,
  applyCategoryOverrides,
  classifyIngredients,
  parseCategoryOverrides,
  type IngredientRow,
} from "./ingredientClassification";

const hash = (name: string) => createHash("sha256").update(name).digest("hex");

function row(
  overrides: Partial<IngredientRow> & Pick<IngredientRow, "id" | "name">,
): IngredientRow {
  return {
    normalized_name: overrides.name.toLowerCase(),
    category: "other",
    category_source_name_hash: hash(overrides.name),
    ...overrides,
  };
}

describe("applyCategoryOverrides (spec 0066 AC-8)", () => {
  const redWine = row({ id: "1", name: "Red Wine" });
  const champagne = row({ id: "2", name: "Champagne", category: "wine_beer" });
  const vodka = row({ id: "3", name: "Vodka", category: "spirit" });

  it("updates a row whose hash matches but whose category differs, with its name hash", () => {
    const plan = applyCategoryOverrides([redWine, champagne, vodka], {
      "red wine": "wine_beer",
      champagne: "wine_beer",
    });
    expect(plan.updates).toEqual([{ id: "1", category: "wine_beer", hash: hash("Red Wine") }]);
    expect([...plan.overriddenIds].sort()).toEqual(["1", "2"]);
    expect(plan.unmatchedKeys).toEqual([]);
  });

  it("lists keys that match no normalized_name", () => {
    const plan = applyCategoryOverrides([vodka], { "no such thing": "other" });
    expect(plan.updates).toEqual([]);
    expect(plan.unmatchedKeys).toEqual(["no such thing"]);
  });

  it("ignores inherited object keys", () => {
    const plan = applyCategoryOverrides([row({ id: "4", name: "constructor" })], {});
    expect(plan.overriddenIds.size).toBe(0);
  });
});

describe("parseCategoryOverrides (spec 0066 AC-8)", () => {
  it("treats a missing map as empty", () => {
    expect(parseCategoryOverrides(undefined)).toEqual({ ok: true, overrides: {} });
  });

  it("accepts known categories on normalized keys", () => {
    expect(parseCategoryOverrides({ "red wine": "wine_beer" })).toEqual({
      ok: true,
      overrides: { "red wine": "wine_beer" },
    });
  });

  it("rejects a value outside INGREDIENT_CATEGORIES", () => {
    const result = parseCategoryOverrides({ "red wine": "wine" });
    expect(result.ok).toBe(false);
  });

  it("rejects a key not in normalized_name form", () => {
    const result = parseCategoryOverrides({ "Red Wine": "wine_beer" });
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("normalized_name") });
  });
});

describe("CLASSIFICATION_INSTRUCTIONS (spec 0066 AC-7)", () => {
  it.each([
    '"wine_beer"',
    "champagne",
    "Corona",
    "hard cider",
    "sake",
    "mead",
    "vermouth, sherry, port",
    "bitters",
    "ginger beer, ginger ale, root beer",
    "0.0%",
    '"Apple Cider" is "wine_beer"',
  ])("names %s", (text) => {
    expect(CLASSIFICATION_INSTRUCTIONS).toContain(text);
  });
});

interface FakeState {
  readonly rows: readonly IngredientRow[];
  readonly updates: Array<{ id: string; values: unknown }>;
  readonly nullCount: { count: number | null; error: { message: string } | null };
}

/** Just the query shapes classifyIngredients uses. */
function fakeSupabase(state: FakeState): SupabaseClient<Database> {
  return {
    from: () => ({
      select: (_columns: string, options?: { head?: boolean }) =>
        options?.head
          ? { is: async () => state.nullCount }
          : Promise.resolve({ data: state.rows, error: null }),
      update: (values: unknown) => ({
        eq: async (_column: string, id: string) => {
          state.updates.push({ id, values });
          return { error: null };
        },
      }),
    }),
  } as unknown as SupabaseClient<Database>;
}

function fakeAnthropic(parse: () => Promise<unknown>): Anthropic & { calls: () => number } {
  const spy = vi.fn(parse);
  return {
    messages: { parse: spy },
    calls: () => spy.mock.calls.length,
  } as unknown as Anthropic & { calls: () => number };
}

describe("classifyIngredients (spec 0066 AC-8, AC-10)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("sets an override with no Haiku call, whatever the hash says, and prints the null count", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const state: FakeState = {
      rows: [row({ id: "1", name: "Red Wine" })],
      updates: [],
      nullCount: { count: 0, error: null },
    };
    const anthropic = fakeAnthropic(async () => ({ parsed_output: { items: [] } }));

    for (const reprocessAll of [false, true]) {
      state.updates.length = 0;
      await classifyIngredients(fakeSupabase(state), anthropic, {
        reprocessAll,
        categoryOverrides: { "red wine": "wine_beer" },
      });
      expect(state.updates).toEqual([
        {
          id: "1",
          values: { category: "wine_beer", category_source_name_hash: hash("Red Wine") },
        },
      ]);
    }
    expect(anthropic.calls()).toBe(0);
    expect(log).toHaveBeenCalledWith(
      "0 ingredients are still unclassified; they count as alcohol until classified.",
    );
  });

  it("leaves a failed batch null and still reports the count", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const state: FakeState = {
      rows: [row({ id: "1", name: "Mystery", category: null, category_source_name_hash: null })],
      updates: [],
      nullCount: { count: 1, error: null },
    };
    const anthropic = fakeAnthropic(async () => {
      throw new Error("overloaded");
    });

    const run = classifyIngredients(fakeSupabase(state), anthropic);
    await vi.runAllTimersAsync();
    await run;

    expect(anthropic.calls()).toBe(3);
    expect(state.updates).toEqual([]);
    expect(log).toHaveBeenCalledWith(
      "1 ingredients are still unclassified; they count as alcohol until classified.",
    );
  });

  it("logs a failed count read and still finishes", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const state: FakeState = {
      rows: [],
      updates: [],
      nullCount: { count: null, error: { message: "timeout" } },
    };

    await expect(
      classifyIngredients(
        fakeSupabase(state),
        fakeAnthropic(async () => ({})),
      ),
    ).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith("Could not count unclassified ingredients:", {
      message: "timeout",
    });
  });
});
