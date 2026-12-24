import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import {
  dismissUnlockIngredient,
  fetchUnlockDismissals,
  restoreUnlockIngredient,
} from "./unlockDismissals";

const rpcClient = (result: { data: unknown; error: unknown }) => {
  const rpc = vi.fn(() => Promise.resolve(result));
  const client = { rpc } as unknown as SupabaseClient<Database>;
  return { client, rpc };
};

const sessionFor = (userId: string | null) => ({
  data: { session: userId ? { user: { id: userId } } : null },
  error: null,
});

const writeClient = (userId: string | null, writeError: unknown = null) => {
  const upsert = vi.fn(() => Promise.resolve({ error: writeError }));
  const eqIngredient = vi.fn(() => Promise.resolve({ error: writeError }));
  const eqUser = vi.fn(() => ({ eq: eqIngredient }));
  const del = vi.fn(() => ({ eq: eqUser }));
  const from = vi.fn(() => ({ upsert, delete: del }));
  const getSession = vi.fn(() => Promise.resolve(sessionFor(userId)));
  const client = { from, auth: { getSession } } as unknown as SupabaseClient<Database>;
  return { client, from, upsert, del, eqUser, eqIngredient };
};

describe("fetchUnlockDismissals (spec 0093)", () => {
  it("maps rows, keeping a null count", async () => {
    const { client } = rpcClient({
      data: [
        {
          ingredient_id: "campari",
          name: "Campari",
          unlock_count: 3,
          dismissed_at: "2026-12-14T10:00:00Z",
        },
        {
          ingredient_id: "absinthe",
          name: "Absinthe",
          unlock_count: null,
          dismissed_at: "2026-12-13T10:00:00Z",
        },
      ],
      error: null,
    });

    await expect(fetchUnlockDismissals(client)).resolves.toEqual([
      {
        ingredientId: "campari",
        name: "Campari",
        unlockCount: 3,
        dismissedAt: "2026-12-14T10:00:00Z",
      },
      {
        ingredientId: "absinthe",
        name: "Absinthe",
        unlockCount: null,
        dismissedAt: "2026-12-13T10:00:00Z",
      },
    ]);
  });

  it("omits mocktails_only when false and sends it when true (AC-8)", async () => {
    const { client, rpc } = rpcClient({ data: [], error: null });

    await fetchUnlockDismissals(client, { locale: "fr" });
    expect(rpc).toHaveBeenLastCalledWith("list_unlock_dismissals", { locale: "fr" });

    await fetchUnlockDismissals(client, { locale: "fr", mocktailsOnly: true });
    expect(rpc).toHaveBeenLastCalledWith("list_unlock_dismissals", {
      locale: "fr",
      mocktails_only: true,
    });
  });

  it("returns [] for null data", async () => {
    const { client } = rpcClient({ data: null, error: null });
    await expect(fetchUnlockDismissals(client)).resolves.toEqual([]);
  });

  it("throws the Supabase error (AC-15)", async () => {
    const error = { message: "no active session", code: "28000" };
    const { client } = rpcClient({ data: null, error });
    await expect(fetchUnlockDismissals(client)).rejects.toBe(error);
  });
});

describe("dismissUnlockIngredient (AC-2)", () => {
  it("upserts the session user's row, ignoring duplicates", async () => {
    const { client, from, upsert } = writeClient("user-1");

    await dismissUnlockIngredient(client, "campari");

    expect(from).toHaveBeenCalledWith("unlock_dismissals");
    expect(upsert).toHaveBeenCalledWith(
      { user_id: "user-1", ingredient_id: "campari" },
      // ignoreDuplicates must stay: the table has no update policy.
      { onConflict: "user_id,ingredient_id", ignoreDuplicates: true },
    );
  });

  it("throws without a session and writes nothing", async () => {
    const { client, upsert } = writeClient(null);
    await expect(dismissUnlockIngredient(client, "campari")).rejects.toThrow("No active session");
    expect(upsert).not.toHaveBeenCalled();
  });

  it("throws the Supabase error", async () => {
    const error = { message: "denied", code: "42501" };
    const { client } = writeClient("user-1", error);
    await expect(dismissUnlockIngredient(client, "campari")).rejects.toBe(error);
  });
});

describe("restoreUnlockIngredient (AC-4, AC-9)", () => {
  it("deletes the row matching both columns", async () => {
    const { client, del, eqUser, eqIngredient } = writeClient("user-1");

    await restoreUnlockIngredient(client, "campari");

    expect(del).toHaveBeenCalled();
    expect(eqUser).toHaveBeenCalledWith("user_id", "user-1");
    expect(eqIngredient).toHaveBeenCalledWith("ingredient_id", "campari");
  });

  it("throws without a session", async () => {
    const { client, del } = writeClient(null);
    await expect(restoreUnlockIngredient(client, "campari")).rejects.toThrow("No active session");
    expect(del).not.toHaveBeenCalled();
  });

  it("throws the Supabase error", async () => {
    const error = { message: "boom" };
    const { client } = writeClient("user-1", error);
    await expect(restoreUnlockIngredient(client, "campari")).rejects.toBe(error);
  });
});
