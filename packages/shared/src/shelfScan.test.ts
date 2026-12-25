import { FunctionsHttpError, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import { GenerateDrinkIdeaError } from "./generateDrinkIdea";
import { addPantryItems, MAX_PANTRY_BATCH } from "./pantry";
import {
  buildShelfScanReview,
  initialShelfScanSelection,
  mapUnmatchedShelfScanRow,
  parseShelfScanResult,
  scanShelf,
  type ShelfScanResult,
} from "./shelfScan";

const RESULT: ShelfScanResult = {
  matches: [
    { ingredientId: "gin", name: "Gin", seen: "Tanqueray", confident: true },
    { ingredientId: "vodka", name: "Vodka", seen: "Absolut?", confident: false },
    { ingredientId: "campari", name: "Campari", seen: "Campari", confident: true },
  ],
  unmatched: [{ seen: "Cynar" }],
  hiddenCount: 0,
};

function clientInvoking(result: { data: unknown; error: unknown }) {
  const invoke = vi.fn(async () => result);
  return { client: { functions: { invoke } } as unknown as SupabaseClient<Database>, invoke };
}

const httpError = (status: number, body: unknown = {}) =>
  new FunctionsHttpError(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );

async function scanError(error: unknown): Promise<GenerateDrinkIdeaError> {
  const { client } = clientInvoking({ data: null, error });
  const caught = await scanShelf(client, { imageBase64: "abc" }).catch((e: unknown) => e);
  expect(caught).toBeInstanceOf(GenerateDrinkIdeaError);
  return caught as GenerateDrinkIdeaError;
}

describe("parseShelfScanResult", () => {
  it("reads a well formed body and drops extra fields", () => {
    const body = {
      ...RESULT,
      matches: RESULT.matches.map((match) => ({ ...match, extra: 1 })),
    };
    expect(parseShelfScanResult(body)).toEqual(RESULT);
  });

  it("rejects a malformed body", () => {
    expect(parseShelfScanResult(null)).toBeNull();
    expect(parseShelfScanResult({ ...RESULT, hiddenCount: "0" })).toBeNull();
    expect(parseShelfScanResult({ ...RESULT, matches: [{ ingredientId: "gin" }] })).toBeNull();
  });
});

describe("scanShelf", () => {
  it("sends the image, locale, and mode, and returns the parsed result", async () => {
    const { client, invoke } = clientInvoking({ data: RESULT, error: null });
    await expect(
      scanShelf(client, { imageBase64: "abc", locale: "fr", mocktailsOnly: true }),
    ).resolves.toEqual(RESULT);
    expect(invoke).toHaveBeenCalledWith("scan-shelf", {
      method: "POST",
      body: { image: "abc", locale: "fr", mocktailsOnly: true },
    });
  });

  // covers: spec 0074 AC-2, AC-7, AC-8, AC-12
  it.each([
    [401, "no_session"],
    [403, "no_session"],
    [400, "bad_image"],
    [502, "generation_failed"],
  ] as const)("maps %i to %s", async (status, reason) => {
    expect((await scanError(httpError(status))).reason).toBe(reason);
  });

  it("carries the limit reason and reset time on a 429", async () => {
    const error = await scanError(
      httpError(429, {
        reason: "user_limit",
        resetsAt: "2026-12-01T00:00:00.000Z",
        signInHelps: false,
      }),
    );
    expect(error.reason).toBe("quota_exceeded");
    expect(error.limitReason).toBe("user_limit");
    expect(error.resetsAt).toBe("2026-12-01T00:00:00.000Z");
  });

  it("fails on a malformed success body or a network error", async () => {
    const { client } = clientInvoking({ data: { matches: "x" }, error: null });
    await expect(scanShelf(client, { imageBase64: "abc" })).rejects.toMatchObject({
      reason: "generation_failed",
    });
    expect((await scanError(new Error("offline"))).reason).toBe("generation_failed");
  });
});

// covers: spec 0074 AC-3, AC-4
describe("buildShelfScanReview", () => {
  it("orders confident, unsure, in pantry, then unmatched, with initial checks", () => {
    const rows = buildShelfScanReview(RESULT, new Set(["campari"]));
    expect(rows.map((row) => [row.kind, row.checked])).toEqual([
      ["match", true],
      ["match", false],
      ["in_pantry", false],
      ["unmatched", false],
    ]);
    expect(rows.map((row) => row.key)).toEqual([
      "match:gin",
      "match:vodka",
      "in_pantry:campari",
      "unmatched:0",
    ]);
  });

  it("selects only the confident rows not in the pantry", () => {
    const rows = buildShelfScanReview(RESULT, new Set(["campari"]));
    expect([...initialShelfScanSelection(rows)]).toEqual(["gin"]);
  });

  it("is empty for an empty scan", () => {
    expect(buildShelfScanReview({ matches: [], unmatched: [], hiddenCount: 0 }, new Set())).toEqual(
      [],
    );
  });
});

// covers: spec 0074 AC-4, AC-5
describe("mapUnmatchedShelfScanRow", () => {
  const pantry = new Set(["campari"]);
  const start = () => {
    const rows = buildShelfScanReview(RESULT, pantry);
    return { rows, selected: initialShelfScanSelection(rows) };
  };

  it("turns the unmatched row into a checked, mapped match in place", () => {
    const next = mapUnmatchedShelfScanRow(
      start(),
      "unmatched:0",
      { ingredientId: "cynar", name: "Cynar" },
      pantry,
    );
    expect(next.rows.at(-1)).toEqual({
      kind: "match",
      key: "match:cynar",
      ingredientId: "cynar",
      name: "Cynar",
      seen: "Cynar",
      confident: true,
      checked: true,
      mapped: true,
    });
    expect([...next.selected].sort()).toEqual(["cynar", "gin"]);
  });

  it("shows an ingredient already in the pantry as in pantry, never selected", () => {
    const next = mapUnmatchedShelfScanRow(
      { rows: buildShelfScanReview({ ...RESULT, matches: [] }, pantry), selected: new Set() },
      "unmatched:0",
      { ingredientId: "campari", name: "Campari" },
      pantry,
    );
    expect(next.rows.map((row) => row.key)).toEqual(["in_pantry:campari"]);
    expect(next.selected.size).toBe(0);
  });

  it("drops the row when the pantry ingredient is already listed", () => {
    const next = mapUnmatchedShelfScanRow(
      start(),
      "unmatched:0",
      { ingredientId: "campari", name: "Campari" },
      pantry,
    );
    expect(next.rows.map((row) => row.key)).toEqual([
      "match:gin",
      "match:vodka",
      "in_pantry:campari",
    ]);
    expect([...next.selected]).toEqual(["gin"]);
  });

  it("merges into a listed match and checks it", () => {
    const next = mapUnmatchedShelfScanRow(
      start(),
      "unmatched:0",
      { ingredientId: "vodka", name: "Vodka" },
      pantry,
    );
    expect(next.rows.filter((row) => row.kind !== "in_pantry").map((row) => row.key)).toEqual([
      "match:gin",
      "match:vodka",
    ]);
    expect([...next.selected].sort()).toEqual(["gin", "vodka"]);
  });

  it("ignores a key that is not an unmatched row", () => {
    const state = start();
    expect(
      mapUnmatchedShelfScanRow(state, "match:gin", { ingredientId: "x", name: "X" }, pantry),
    ).toEqual(state);
  });
});

function pantryClient(userId: string | null, upsertError: unknown = null) {
  const upsert = vi.fn(async () => ({ error: upsertError }));
  const from = vi.fn(() => ({ upsert }));
  const client = {
    auth: {
      getSession: async () => ({
        data: { session: userId === null ? null : { user: { id: userId } } },
        error: null,
      }),
    },
    from,
  } as unknown as SupabaseClient<Database>;
  return { client, upsert, from };
}

// covers: spec 0074 AC-6
describe("addPantryItems", () => {
  it("upserts every unique id in one call, leaving existing rows alone", async () => {
    const { client, upsert, from } = pantryClient("user-1");
    await addPantryItems(client, ["gin", "vodka", "gin"]);
    expect(from).toHaveBeenCalledWith("pantry_items");
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledWith(
      [
        { user_id: "user-1", ingredient_id: "gin" },
        { user_id: "user-1", ingredient_id: "vodka" },
      ],
      { onConflict: "user_id,ingredient_id", ignoreDuplicates: true },
    );
  });

  it("does nothing for an empty list", async () => {
    const { client, upsert } = pantryClient("user-1");
    await addPantryItems(client, []);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("refuses more than the batch limit, a missing session, or a failed upsert", async () => {
    const tooMany = Array.from({ length: MAX_PANTRY_BATCH + 1 }, (_, i) => `id-${i}`);
    await expect(addPantryItems(pantryClient("user-1").client, tooMany)).rejects.toThrow();
    await expect(addPantryItems(pantryClient(null).client, ["gin"])).rejects.toThrow();
    await expect(
      addPantryItems(pantryClient("user-1", { message: "denied" }).client, ["gin"]),
    ).rejects.toEqual({ message: "denied" });
  });
});
