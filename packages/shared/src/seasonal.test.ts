import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import {
  fetchActiveSeasonalCollection,
  fetchDrinkOfTheDay,
  fetchSeasonalCollectionRecipes,
  fetchSeasonalCollections,
  formatSeasonalWindow,
  toLocalIsoDate,
} from "./seasonal";

describe("toLocalIsoDate (spec 0080 AC-2)", () => {
  it("formats the local calendar date with zero padding", () => {
    expect(toLocalIsoDate(new Date(2026, 0, 5, 12))).toBe("2026-01-05");
  });

  it("uses the local date, not the UTC one, just before local midnight", () => {
    expect(toLocalIsoDate(new Date(2026, 11, 31, 23, 59, 59))).toBe("2026-12-31");
  });

  it("uses the local date just after local midnight", () => {
    expect(toLocalIsoDate(new Date(2027, 0, 1, 0, 0, 1))).toBe("2027-01-01");
  });
});

describe("fetchDrinkOfTheDay (spec 0080 AC-1, AC-15)", () => {
  const row = {
    id: "5b1f0c2e-3d4a-4b5c-8d6e-7f8091a2b3c4",
    name: "Negroni",
    image_url: "https://example.com/negroni.jpg",
    alcoholic_status: "alcoholic",
    base_name: "Negroni",
  };

  function clientReturning(data: unknown, error: { code?: string; message: string } | null = null) {
    const rpc = vi.fn().mockResolvedValue({ data, error });
    return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
  }

  it("maps the row to a recipe card result", async () => {
    const { client } = clientReturning([row]);
    expect(await fetchDrinkOfTheDay(client, { localDate: "2026-12-03", locale: "fr" })).toEqual({
      id: row.id,
      name: "Negroni",
      imageUrl: row.image_url,
      alcoholicStatus: "alcoholic",
      baseName: "Negroni",
    });
  });

  it("sends the local date and locale, and the mode flag only when on", async () => {
    const { client, rpc } = clientReturning([row]);
    await fetchDrinkOfTheDay(client, { localDate: "2026-12-03", locale: "fr" });
    await fetchDrinkOfTheDay(client, { localDate: "2026-12-03", mocktailsOnly: true });
    expect(rpc.mock.calls).toEqual([
      ["drink_of_the_day", { local_date: "2026-12-03", locale: "fr" }],
      ["drink_of_the_day", { local_date: "2026-12-03", locale: "en", mocktails_only: true }],
    ]);
  });

  it("returns null for an empty pool", async () => {
    const { client } = clientReturning([]);
    expect(await fetchDrinkOfTheDay(client, { localDate: "2026-12-03" })).toBeNull();
  });

  it("throws the Supabase error so the query fails", async () => {
    const error = { code: "500", message: "boom" };
    const { client } = clientReturning(null, error);
    await expect(fetchDrinkOfTheDay(client, { localDate: "2026-12-03" })).rejects.toBe(error);
  });
});

describe("fetchActiveSeasonalCollection (spec 0080 AC-5, AC-15)", () => {
  const collection = {
    collection_slug: "christmas",
    collection_kind: "holiday",
    collection_name: "Christmas drinks",
    collection_description: "Festive drinks for the season.",
  };
  const rows = [
    {
      ...collection,
      id: "a1",
      name: "Eggnog",
      image_url: "https://example.com/a.jpg",
      alcoholic_status: "alcoholic",
      base_name: "Eggnog",
    },
    {
      ...collection,
      id: "b2",
      name: "Vin chaud",
      image_url: "https://example.com/b.jpg",
      alcoholic_status: "alcoholic",
      base_name: "Mulled Wine",
    },
  ];

  function clientReturning(data: unknown, error: { code?: string; message: string } | null = null) {
    const rpc = vi.fn().mockResolvedValue({ data, error });
    return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
  }

  it("groups the rows into one collection with its drinks in order", async () => {
    const { client } = clientReturning(rows);
    expect(await fetchActiveSeasonalCollection(client, { localDate: "2026-12-03" })).toEqual({
      slug: "christmas",
      kind: "holiday",
      name: "Christmas drinks",
      description: "Festive drinks for the season.",
      recipes: [
        {
          id: "a1",
          name: "Eggnog",
          imageUrl: "https://example.com/a.jpg",
          alcoholicStatus: "alcoholic",
          baseName: "Eggnog",
        },
        {
          id: "b2",
          name: "Vin chaud",
          imageUrl: "https://example.com/b.jpg",
          alcoholicStatus: "alcoholic",
          baseName: "Mulled Wine",
        },
      ],
    });
  });

  it("sends the date, locale, and row size, and the mode flag only when on", async () => {
    const { client, rpc } = clientReturning(rows);
    await fetchActiveSeasonalCollection(client, { localDate: "2026-12-03", locale: "ja" });
    await fetchActiveSeasonalCollection(client, {
      localDate: "2026-12-03",
      mocktailsOnly: true,
      limit: 5,
    });
    expect(rpc.mock.calls).toEqual([
      ["active_seasonal_collection", { local_date: "2026-12-03", locale: "ja", page_limit: 10 }],
      [
        "active_seasonal_collection",
        { local_date: "2026-12-03", locale: "en", page_limit: 5, mocktails_only: true },
      ],
    ]);
  });

  it("reads any kind other than holiday as a season", async () => {
    const { client } = clientReturning([{ ...rows[0], collection_kind: "season" }]);
    expect((await fetchActiveSeasonalCollection(client, { localDate: "2026-12-03" }))?.kind).toBe(
      "season",
    );
  });

  it("returns null when no collection qualifies", async () => {
    const { client } = clientReturning([]);
    expect(await fetchActiveSeasonalCollection(client, { localDate: "2026-12-03" })).toBeNull();
  });

  it("throws the Supabase error so the query fails", async () => {
    const error = { code: "500", message: "boom" };
    const { client } = clientReturning(null, error);
    await expect(fetchActiveSeasonalCollection(client, { localDate: "2026-12-03" })).rejects.toBe(
      error,
    );
  });
});

function rpcClient(data: unknown, error: { code?: string; message: string } | null = null) {
  const rpc = vi.fn().mockResolvedValue({ data, error });
  return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
}

describe("fetchSeasonalCollections (spec 0080 AC-9, AC-11)", () => {
  const row = {
    slug: "christmas",
    kind: "holiday",
    name: "Christmas drinks",
    description: "Festive drinks.",
    drink_count: 42,
    is_active: true,
    window_starts_on: "2026-12-01",
    window_ends_on: "2026-12-25",
  };

  it("maps each row to a summary", async () => {
    const { client } = rpcClient([
      row,
      { ...row, slug: "summer", kind: "season", is_active: false },
    ]);
    expect(await fetchSeasonalCollections(client, { locale: "es" })).toEqual([
      {
        slug: "christmas",
        kind: "holiday",
        name: "Christmas drinks",
        description: "Festive drinks.",
        drinkCount: 42,
        isActive: true,
        windowStartsOn: "2026-12-01",
        windowEndsOn: "2026-12-25",
      },
      expect.objectContaining({ slug: "summer", kind: "season", isActive: false }),
    ]);
  });

  it("sends the locale, and the date only when given", async () => {
    const { client, rpc } = rpcClient([]);
    await fetchSeasonalCollections(client, { locale: "ja" });
    expect(rpc).toHaveBeenLastCalledWith("seasonal_collections_list", { locale: "ja" });
    await fetchSeasonalCollections(client, { onDate: "2027-01-01" });
    expect(rpc).toHaveBeenLastCalledWith("seasonal_collections_list", {
      locale: "en",
      on_date: "2027-01-01",
    });
  });

  it("throws the Supabase error", async () => {
    const { client } = rpcClient(null, { message: "boom" });
    await expect(fetchSeasonalCollections(client)).rejects.toEqual({ message: "boom" });
  });
});

describe("fetchSeasonalCollectionRecipes (spec 0080 AC-10, AC-14)", () => {
  const row = {
    collection_name: "Christmas drinks",
    collection_description: "Festive drinks.",
    id: "5b1f0c2e-3d4a-4b5c-8d6e-7f8091a2b3c4",
    name: "Eggnog",
    image_url: null,
    alcoholic_status: "alcoholic",
    base_name: "Eggnog",
    total_count: 61,
  };

  it("maps the rows and reads the total from the first row", async () => {
    const { client } = rpcClient([row]);
    expect(await fetchSeasonalCollectionRecipes(client, { slug: "christmas" })).toEqual({
      collection: { name: "Christmas drinks", description: "Festive drinks." },
      recipes: [
        {
          id: row.id,
          name: "Eggnog",
          imageUrl: null,
          alcoholicStatus: "alcoholic",
          baseName: "Eggnog",
        },
      ],
      totalCount: 61,
    });
  });

  it("sends the slug, page, and locale, and the mode flag only when on", async () => {
    const { client, rpc } = rpcClient([]);
    await fetchSeasonalCollectionRecipes(client, { slug: "winter", locale: "fr", offset: 48 });
    expect(rpc).toHaveBeenLastCalledWith("seasonal_collection_recipes", {
      collection_slug: "winter",
      locale: "fr",
      page_limit: 48,
      page_offset: 48,
    });
    await fetchSeasonalCollectionRecipes(client, { slug: "winter", mocktailsOnly: true });
    expect(rpc).toHaveBeenLastCalledWith(
      "seasonal_collection_recipes",
      expect.objectContaining({ mocktails_only: true }),
    );
  });

  it("returns an empty page with a zero total when nothing matches", async () => {
    const { client } = rpcClient([]);
    expect(await fetchSeasonalCollectionRecipes(client, { slug: "nope" })).toEqual({
      collection: null,
      recipes: [],
      totalCount: 0,
    });
  });

  it("throws the Supabase error", async () => {
    const { client } = rpcClient(null, { message: "boom" });
    await expect(fetchSeasonalCollectionRecipes(client, { slug: "winter" })).rejects.toEqual({
      message: "boom",
    });
  });
});

describe("formatSeasonalWindow (spec 0080 AC-10)", () => {
  it("formats a month and day range in the locale, without the year", () => {
    const text = formatSeasonalWindow("2026-12-01", "2026-12-25", "en");
    expect(text).toMatch(/Dec/);
    expect(text).toMatch(/25/);
    expect(text).not.toMatch(/2026/);
  });

  it("formats a range that wraps the year end, still without the years", () => {
    const text = formatSeasonalWindow("2026-12-26", "2027-01-01", "en");
    expect(text).toMatch(/Dec/);
    expect(text).toMatch(/Jan/);
    expect(text).not.toMatch(/2026|2027/);
  });

  it("formats in UTC, so the calendar date never shifts", () => {
    expect(formatSeasonalWindow("2027-03-01", "2027-03-31", "en")).toMatch(/Mar/);
    expect(formatSeasonalWindow("2027-03-01", "2027-03-31", "en")).not.toMatch(/Feb/);
  });

  it("uses the visitor's locale", () => {
    expect(formatSeasonalWindow("2026-12-01", "2026-12-25", "fr")).toMatch(/déc/);
  });

  it("returns null when an end is missing or malformed", () => {
    expect(formatSeasonalWindow(null, "2026-12-25", "en")).toBeNull();
    expect(formatSeasonalWindow("2026-12-01", null, "en")).toBeNull();
    expect(formatSeasonalWindow("12/01/2026", "2026-12-25", "en")).toBeNull();
  });
});
