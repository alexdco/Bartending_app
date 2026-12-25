import { describe, expect, it, vi } from "vitest";
import type { Database } from "@bartendingapp/shared";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("@/lib/supabase-public", () => ({ supabasePublic: { tag: "public-client" } }));

const { loadStarterBottles } = await import("./starter-bottles-data");

const stubClient = (result: { data: unknown; error: unknown }) => {
  const rpc = vi.fn().mockResolvedValue(result);
  return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
};

const catalog = {
  recipes: [
    { id: "r1", name: "Gimlet", base_name: "Gimlet", fame_score: 5, ingredient_ids: ["gin"] },
    {
      id: "r2",
      name: "Martini",
      base_name: "Martini",
      fame_score: 9,
      ingredient_ids: ["gin", "vermouth"],
    },
    { id: "r3", name: "Daiquiri", base_name: "Daiquiri", fame_score: 7, ingredient_ids: ["rum"] },
  ],
  ingredients: [
    { id: "gin", name: "Gin", base_name: "Gin" },
    { id: "rum", name: "Rum", base_name: "Rum" },
    { id: "vermouth", name: "Dry vermouth", base_name: "Dry vermouth" },
  ],
};

describe("loadStarterBottles (spec 0095 AC-2, AC-13)", () => {
  it("reads the bar catalog in the page locale and ranks from an empty pantry", async () => {
    const { client, rpc } = stubClient({ data: catalog, error: null });

    const kit = await loadStarterBottles(client, "fr");

    // The bar kit: no mocktails_only flag is sent.
    expect(rpc).toHaveBeenCalledWith("starter_kit_catalog", { locale: "fr" });
    expect(kit.ownedCount).toBe(0);
    expect(kit.baselineCount).toBe(0);
    // Gin and rum each complete one drink; the Daiquiri is more famous (AC-5 tie break).
    expect(kit.rows.map((row) => row.ingredientId)).toEqual(["rum", "gin", "vermouth"]);
    expect(kit.rows.map((row) => row.runningTotal)).toEqual([1, 2, 3]);
  });

  it("throws on a Supabase error instead of returning an empty kit", async () => {
    const failure = { message: "boom", code: "500" };
    const { client } = stubClient({ data: null, error: failure });

    await expect(loadStarterBottles(client, "en")).rejects.toBe(failure);
  });
});
