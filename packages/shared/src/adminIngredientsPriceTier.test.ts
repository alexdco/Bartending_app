import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import {
  fetchAdminIngredients,
  setIngredientPriceTier,
  showsPriceTierSelect,
} from "./adminIngredients";

const id = "11111111-1111-4111-8111-111111111111";

/** A chainable query builder that records every call and resolves to `result`. */
function queryClient(result: { data: unknown[]; error: unknown; count: number }) {
  const calls: [string, ...unknown[]][] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "order", "range", "ilike", "is", "eq", "or"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder.then = (resolve: (value: typeof result) => unknown) => resolve(result);
  const client = { from: vi.fn(() => builder) } as unknown as SupabaseClient<Database>;
  return { client, calls };
}

const row = {
  id,
  name: "Gin",
  allergens: [],
  category: "spirit",
  abv: 40,
  volume_role: null,
  syrup_kind: null,
  is_staple: false,
  price_tier: "mid",
};

describe("fetchAdminIngredients price tier (spec 0106 AC-13)", () => {
  it("reads is_staple and price_tier, mapping an unknown tier to null", async () => {
    const { client, calls } = queryClient({
      data: [row, { ...row, id: "x", price_tier: "cheap" }, { ...row, id: "y", price_tier: null }],
      error: null,
      count: 3,
    });
    const result = await fetchAdminIngredients(client);
    expect(calls[0]?.[1]).toContain("is_staple, price_tier");
    expect(result.ingredients.map((i) => [i.isStaple, i.priceTier])).toEqual([
      [false, "mid"],
      [false, null],
      [false, null],
    ]);
  });

  it("adds no filter by default", async () => {
    const { client, calls } = queryClient({ data: [], error: null, count: 0 });
    await fetchAdminIngredients(client);
    expect(calls.map(([method]) => method)).not.toContain("or");
    expect(calls.map(([method]) => method)).not.toContain("eq");
  });

  it("filters to non staple alcoholic rows with no tier, a null category included", async () => {
    const { client, calls } = queryClient({ data: [], error: null, count: 0 });
    await fetchAdminIngredients(client, { priceTierUnsetOnly: true });
    expect(calls).toContainEqual(["eq", "is_staple", false]);
    expect(calls).toContainEqual(["is", "price_tier", null]);
    expect(calls).toContainEqual(["or", "category.is.null,category.in.(spirit,liqueur,wine_beer)"]);
  });
});

describe("showsPriceTierSelect (spec 0106 AC-13)", () => {
  it("shows for non staple alcoholic rows, a null category included", () => {
    expect(showsPriceTierSelect({ isStaple: false, category: "spirit" })).toBe(true);
    expect(showsPriceTierSelect({ isStaple: false, category: null })).toBe(true);
  });

  it("hides for staples and non alcoholic rows", () => {
    expect(showsPriceTierSelect({ isStaple: true, category: "spirit" })).toBe(false);
    expect(showsPriceTierSelect({ isStaple: false, category: "citrus" })).toBe(false);
    expect(showsPriceTierSelect({ isStaple: false, category: "other" })).toBe(false);
  });
});

describe("setIngredientPriceTier (spec 0106 AC-13)", () => {
  function clientReturning(error: { code?: string; message: string } | null) {
    const rpc = vi.fn().mockResolvedValue({ data: null, error });
    return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
  }

  it("sends p_tier, and omits it for Not set (null clears)", async () => {
    const { client, rpc } = clientReturning(null);
    expect(await setIngredientPriceTier(client, id, "budget")).toEqual({ ok: true });
    expect(await setIngredientPriceTier(client, id, null)).toEqual({ ok: true });
    expect(rpc.mock.calls).toEqual([
      ["admin_set_ingredient_price_tier", { p_id: id, p_tier: "budget" }],
      ["admin_set_ingredient_price_tier", { p_id: id }],
    ]);
  });

  it.each([
    ["42501", "forbidden"],
    ["22023", "invalid"],
    ["P0002", "not_found"],
    [undefined, "network"],
  ] as const)("maps error code %s to %s", async (code, reason) => {
    const { client } = clientReturning({ code, message: "failed" });
    expect(await setIngredientPriceTier(client, id, "mid")).toEqual({ ok: false, reason });
  });

  it("returns network instead of throwing when the request rejects", async () => {
    const rpc = vi.fn().mockRejectedValue(new Error("offline"));
    const client = { rpc } as unknown as SupabaseClient<Database>;
    expect(await setIngredientPriceTier(client, id, "mid")).toEqual({
      ok: false,
      reason: "network",
    });
  });
});
