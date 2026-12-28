import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import {
  DEFAULT_SEARCH_SORT,
  SEARCH_SORTS,
  isMocktailVersionResult,
  parseSearchSort,
  searchHiddenByGear,
  searchRecipes,
} from "./recipes";

describe("parseSearchSort (spec 0061 AC-8, AC-14)", () => {
  it("reads exactly 'az' as A to Z", () => {
    expect(parseSearchSort("az")).toBe("az");
  });

  it("reads exactly 'for_you' as For you (spec 0081 AC-10)", () => {
    expect(parseSearchSort("for_you")).toBe("for_you");
  });

  it.each([
    ["zzz"],
    ["AZ"],
    [" az"],
    [""],
    [undefined],
    [null],
    [["az"]],
    [1],
    ["popular"],
    ["FOR_YOU"],
    ["for-you"],
  ])("reads %j as Popular", (raw) => {
    expect(parseSearchSort(raw)).toBe("popular");
  });

  it("defaults to Popular and lists the three sorts", () => {
    expect(DEFAULT_SEARCH_SORT).toBe("popular");
    expect(SEARCH_SORTS).toEqual(["popular", "az", "for_you"]);
  });
});

describe("searchRecipes sort (spec 0061 AC-3, AC-14)", () => {
  function fakeClient() {
    const rpc = vi.fn(() => Promise.resolve({ data: [], error: null }));
    return { rpc, client: { rpc } as unknown as SupabaseClient<Database> };
  }

  it("always sends sort_order, Popular when no sort is given", async () => {
    const { rpc, client } = fakeClient();
    await searchRecipes(client, { query: "lime", locale: "es" });
    expect(rpc).toHaveBeenCalledWith("search_recipes", {
      query: "lime",
      status_filter: undefined,
      page_limit: 20,
      page_offset: 0,
      locale: "es",
      sort_order: "popular",
    });
  });

  it("passes A to Z through as 'az'", async () => {
    const { rpc, client } = fakeClient();
    await searchRecipes(client, { sort: "az", statusFilter: "cocktail" });
    expect(rpc).toHaveBeenCalledWith(
      "search_recipes",
      expect.objectContaining({ sort_order: "az", status_filter: "cocktail" }),
    );
  });

  it("throws the Supabase error as before", async () => {
    const error = { message: "boom" };
    const rpc = vi.fn(() => Promise.resolve({ data: null, error }));
    const client = { rpc } as unknown as SupabaseClient<Database>;
    await expect(searchRecipes(client, { sort: "az" })).rejects.toBe(error);
  });
});

describe("searchHiddenByGear (spec 0075 AC-11)", () => {
  const row = {
    id: "r1",
    name: "Daiquiri",
    image_url: null,
    alcoholic_status: "alcoholic",
    base_name: "Daiquiri",
    missing_tools: null,
    missing_glass_family: null,
    hidden_by_gear: 0,
  };

  it("probes the same search without gear, one row", async () => {
    const rpc = vi.fn(() => Promise.resolve({ data: [row], error: null }));
    const client = { rpc } as unknown as SupabaseClient<Database>;
    await expect(
      searchHiddenByGear(client, {
        query: "daiquiri",
        locale: "en",
        sort: "az",
        mocktailsOnly: true,
      }),
    ).resolves.toBe(true);
    expect(rpc).toHaveBeenCalledWith("search_recipes", {
      query: "daiquiri",
      status_filter: undefined,
      page_limit: 1,
      page_offset: 0,
      locale: "en",
      sort_order: "az",
      mocktails_only: true,
    });
  });

  it("is false when nothing matches even without gear", async () => {
    const rpc = vi.fn(() => Promise.resolve({ data: [], error: null }));
    const client = { rpc } as unknown as SupabaseClient<Database>;
    await expect(searchHiddenByGear(client, { query: "xyznope" })).resolves.toBe(false);
  });
});

describe("searchRecipes mocktail version chip (spec 0097 AC-3, AC-5)", () => {
  function client() {
    const rpc = vi.fn(() => Promise.resolve({ data: [], error: null }));
    return { rpc, client: { rpc } as unknown as SupabaseClient<Database> };
  }

  it("never sends mocktail_version_only when the chip is off", async () => {
    const { rpc, client: c } = client();
    await searchRecipes(c, { query: "gin" });
    expect(rpc).toHaveBeenCalledWith(
      "search_recipes",
      expect.not.objectContaining({ mocktail_version_only: expect.anything() }),
    );
  });

  it("sends mocktail_version_only when the chip is on", async () => {
    const { rpc, client: c } = client();
    await searchRecipes(c, { query: "gin", mocktailVersionOnly: true });
    expect(rpc).toHaveBeenCalledWith(
      "search_recipes",
      expect.objectContaining({ mocktail_version_only: true }),
    );
  });

  it("keeps the chip on the gear probe", async () => {
    const { rpc, client: c } = client();
    await searchHiddenByGear(c, { query: "gin", mocktailVersionOnly: true });
    expect(rpc).toHaveBeenCalledWith(
      "search_recipes",
      expect.objectContaining({ mocktail_version_only: true, page_limit: 1 }),
    );
  });
});

describe("isMocktailVersionResult (Cocktail and Mocktail chips)", () => {
  it("marks a drink that is not non alcoholic as its mocktail version under Mocktails", () => {
    expect(isMocktailVersionResult("mocktail", "alcoholic")).toBe(true);
    expect(isMocktailVersionResult("mocktail", "optional")).toBe(true);
  });

  it("shows an already non alcoholic drink as itself", () => {
    expect(isMocktailVersionResult("mocktail", "non_alcoholic")).toBe(false);
  });

  it("never marks a version under Cocktails or with no filter", () => {
    expect(isMocktailVersionResult("cocktail", "alcoholic")).toBe(false);
    expect(isMocktailVersionResult(null, "alcoholic")).toBe(false);
  });
});
