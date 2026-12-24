import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import {
  fetchPairingFoods,
  isFoodGroup,
  parseRecipeFoodPairings,
  sortPairingFoods,
  validatePairingSelection,
  type PairingFood,
} from "./foodPairings";

describe("parseRecipeFoodPairings", () => {
  it("sorts out of order input by position", () => {
    const parsed = parseRecipeFoodPairings([
      { id: "dark_chocolate", name: "Dark chocolate", position: 3 },
      { id: "salted_nuts", name: "Salted nuts", position: 1 },
      { id: "aged_cheddar", name: "Aged cheddar", position: 2 },
    ]);
    expect(parsed.map((p) => p.id)).toEqual(["salted_nuts", "aged_cheddar", "dark_chocolate"]);
  });

  it("drops a malformed element and keeps the rest", () => {
    const parsed = parseRecipeFoodPairings([
      { id: "salted_nuts", name: "Salted nuts", position: 1 },
      { id: "", name: "Blank id", position: 2 },
      { id: "aged_cheddar", name: "  ", position: 2 },
      { id: "x", name: "Bad position", position: 0 },
      { id: "y", name: "Fraction", position: 1.5 },
      null,
      "salted_nuts",
      { id: "dark_chocolate", name: "Dark chocolate", position: 2 },
    ]);
    expect(parsed).toEqual([
      { id: "salted_nuts", name: "Salted nuts", position: 1 },
      { id: "dark_chocolate", name: "Dark chocolate", position: 2 },
    ]);
  });

  it.each([null, undefined, {}, "[]", 3])("reads %p as no pairings", (value) => {
    expect(parseRecipeFoodPairings(value)).toEqual([]);
  });

  it("reads an empty array as no pairings", () => {
    expect(parseRecipeFoodPairings([])).toEqual([]);
  });
});

describe("validatePairingSelection", () => {
  it.each([[[]], [["a", "b"]], [["a", "b", "c"]]])("accepts %j", (ids) => {
    expect(validatePairingSelection(ids)).toEqual({ ok: true });
  });

  it.each([[["a"]], [["a", "b", "c", "d"]]])("rejects the count of %j", (ids) => {
    expect(validatePairingSelection(ids)).toEqual({ ok: false, reason: "count" });
  });

  it("rejects a duplicate", () => {
    expect(validatePairingSelection(["a", "b", "a"])).toEqual({ ok: false, reason: "duplicate" });
  });
});

describe("isFoodGroup", () => {
  it("knows the six groups only", () => {
    expect(isFoodGroup("cheese")).toBe(true);
    expect(isFoodGroup("drinks")).toBe(false);
    expect(isFoodGroup(null)).toBe(false);
  });
});

describe("sortPairingFoods", () => {
  it("orders by group, then sort order, then id", () => {
    const foods: readonly PairingFood[] = [
      { id: "dark_chocolate", name: "Dark chocolate", foodGroup: "dessert", sortOrder: 1 },
      { id: "olives", name: "Olives", foodGroup: "snack", sortOrder: 2 },
      { id: "brie", name: "Brie", foodGroup: "cheese", sortOrder: 1 },
      { id: "b_nuts", name: "Nuts B", foodGroup: "snack", sortOrder: 1 },
      { id: "a_nuts", name: "Nuts A", foodGroup: "snack", sortOrder: 1 },
    ];
    expect(sortPairingFoods(foods).map((f) => f.id)).toEqual([
      "a_nuts",
      "b_nuts",
      "olives",
      "brie",
      "dark_chocolate",
    ]);
  });
});

const clientReturning = (result: unknown) =>
  ({
    from: vi.fn(() => ({ select: vi.fn(() => Promise.resolve(result)) })),
  }) as unknown as SupabaseClient<Database>;

describe("fetchPairingFoods", () => {
  it("maps, drops an unknown group, and sorts", async () => {
    const result = await fetchPairingFoods(
      clientReturning({
        data: [
          { id: "dark_chocolate", name: "Dark chocolate", food_group: "dessert", sort_order: 1 },
          { id: "mystery", name: "Mystery", food_group: "drinks", sort_order: 1 },
          { id: "salted_nuts", name: "Salted nuts", food_group: "snack", sort_order: 1 },
        ],
        error: null,
      }),
    );
    expect(result).toEqual({
      ok: true,
      value: [
        { id: "salted_nuts", name: "Salted nuts", foodGroup: "snack", sortOrder: 1 },
        { id: "dark_chocolate", name: "Dark chocolate", foodGroup: "dessert", sortOrder: 1 },
      ],
    });
  });

  it("returns a request error instead of throwing", async () => {
    const cause = { message: "boom" };
    expect(await fetchPairingFoods(clientReturning({ data: null, error: cause }))).toEqual({
      ok: false,
      error: "unknown",
      cause,
    });
  });
});
