import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import { fetchDrinkOfTheDay, toLocalIsoDate } from "./seasonal";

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
