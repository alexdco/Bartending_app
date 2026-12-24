import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import { fetchMocktailVersionAvailable } from "./mocktailVersionSearch";

function fakeClient(result: { data: unknown; error: unknown }) {
  const rpc = vi.fn(() => Promise.resolve(result));
  return { rpc, client: { rpc } as unknown as SupabaseClient<Database> };
}

describe("fetchMocktailVersionAvailable (spec 0097 AC-5)", () => {
  it("returns the RPC's boolean", async () => {
    const { rpc, client } = fakeClient({ data: true, error: null });
    await expect(fetchMocktailVersionAvailable(client)).resolves.toBe(true);
    expect(rpc).toHaveBeenCalledWith("mocktail_version_available");
  });

  it("reads anything but true as false", async () => {
    const { client } = fakeClient({ data: null, error: null });
    await expect(fetchMocktailVersionAvailable(client)).resolves.toBe(false);
  });

  it("throws the RPC error", async () => {
    const error = { message: "missing function" };
    const { client } = fakeClient({ data: null, error });
    await expect(fetchMocktailVersionAvailable(client)).rejects.toBe(error);
  });
});
