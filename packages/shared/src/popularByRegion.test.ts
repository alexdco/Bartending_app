import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import { fetchPopularByRegion, listPopularRegions } from "./popularByRegion";

// Spec 0010: the shared fetch layer both apps call (AC-6). The Supabase RPC
// is the mocked boundary; the mapping and error handling are real.

type RpcResult = { data: unknown; error: unknown };

const clientReturning = (result: RpcResult) => {
  const rpc = vi.fn().mockResolvedValue(result);
  const client = { rpc } as unknown as SupabaseClient<Database>;
  return { client, rpc };
};

const row = (name: string, rank: number) => ({
  id: `id-${rank}`,
  name,
  base_name: `${name} (en)`,
  image_url: rank === 2 ? null : `https://example.test/${rank}.jpg`,
  alcoholic_status: "Alcoholic",
  popularity_rank: rank,
});

describe("listPopularRegions", () => {
  it("returns the region names in the order the database returns them (AC-2)", async () => {
    const { client } = clientReturning({
      data: [{ region_name: "American" }, { region_name: "Asian" }, { region_name: "Mexican" }],
      error: null,
    });

    await expect(listPopularRegions(client)).resolves.toEqual(["American", "Asian", "Mexican"]);
  });

  it("calls list_popular_regions with no arguments by default", async () => {
    const { client, rpc } = clientReturning({ data: [], error: null });

    await listPopularRegions(client);

    expect(rpc).toHaveBeenCalledWith("list_popular_regions");
  });

  it("asks only for regions with a mocktail safe recipe in mocktails only mode", async () => {
    const { client, rpc } = clientReturning({ data: [], error: null });

    await listPopularRegions(client, { mocktailsOnly: true });

    expect(rpc).toHaveBeenCalledWith("list_popular_regions", { mocktails_only: true });
  });

  it("returns an empty list when no region has a tagged recipe (AC-2)", async () => {
    const { client } = clientReturning({ data: [], error: null });

    await expect(listPopularRegions(client)).resolves.toEqual([]);
  });

  it("returns an empty list when the RPC returns no data", async () => {
    const { client } = clientReturning({ data: null, error: null });

    await expect(listPopularRegions(client)).resolves.toEqual([]);
  });

  it("throws the query error so the caller can show its error state (AC-5)", async () => {
    const failure = { message: "fetch failed", code: "" };
    const { client } = clientReturning({ data: null, error: failure });

    await expect(listPopularRegions(client)).rejects.toBe(failure);
  });
});

describe("fetchPopularByRegion", () => {
  it("maps every row to a recipe, keeping rank order and count (AC-1, AC-3)", async () => {
    const { client } = clientReturning({
      data: [row("Margarita", 1), row("House Margarita", 2), row("Tequila Sunrise", 3)],
      error: null,
    });

    const recipes = await fetchPopularByRegion(client, "Mexican");

    expect(recipes).toEqual([
      {
        id: "id-1",
        name: "Margarita",
        baseName: "Margarita (en)",
        imageUrl: "https://example.test/1.jpg",
        alcoholicStatus: "Alcoholic",
        popularityRank: 1,
      },
      {
        id: "id-2",
        name: "House Margarita",
        baseName: "House Margarita (en)",
        imageUrl: null,
        alcoholicStatus: "Alcoholic",
        popularityRank: 2,
      },
      {
        id: "id-3",
        name: "Tequila Sunrise",
        baseName: "Tequila Sunrise (en)",
        imageUrl: "https://example.test/3.jpg",
        alcoholicStatus: "Alcoholic",
        popularityRank: 3,
      },
    ]);
  });

  it("never pads a short region: fewer than ten rows stay that many (AC-3)", async () => {
    const { client } = clientReturning({
      data: [row("Negroni", 1), row("Spritz", 2)],
      error: null,
    });

    const recipes = await fetchPopularByRegion(client, "Italian");

    expect(recipes.map((recipe) => recipe.popularityRank)).toEqual([1, 2]);
  });

  it("filters by the region and defaults to the English locale", async () => {
    const { client, rpc } = clientReturning({ data: [], error: null });

    await fetchPopularByRegion(client, "International/Global");

    expect(rpc).toHaveBeenCalledWith("popular_recipes_by_region", {
      region_filter: "International/Global",
      locale: "en",
    });
  });

  it("passes the requested locale through for translated names", async () => {
    const { client, rpc } = clientReturning({ data: [], error: null });

    await fetchPopularByRegion(client, "French", "fr");

    expect(rpc).toHaveBeenCalledWith("popular_recipes_by_region", {
      region_filter: "French",
      locale: "fr",
    });
  });

  it("adds mocktails_only only when mocktails only mode is on", async () => {
    const { client, rpc } = clientReturning({ data: [], error: null });

    await fetchPopularByRegion(client, "Cuban", "en", { mocktailsOnly: true });

    expect(rpc).toHaveBeenCalledWith("popular_recipes_by_region", {
      region_filter: "Cuban",
      locale: "en",
      mocktails_only: true,
    });
  });

  it("returns an empty list when the RPC returns no data", async () => {
    const { client } = clientReturning({ data: null, error: null });

    await expect(fetchPopularByRegion(client, "British")).resolves.toEqual([]);
  });

  it("throws the query error so the caller can show its error state (AC-5)", async () => {
    const failure = { message: "timeout", code: "57014" };
    const { client } = clientReturning({ data: null, error: failure });

    await expect(fetchPopularByRegion(client, "Asian")).rejects.toBe(failure);
  });
});
