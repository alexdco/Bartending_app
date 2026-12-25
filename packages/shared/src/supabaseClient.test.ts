import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import { createSupabaseClient, ensureAnonymousSession } from "./supabaseClient";

describe("createSupabaseClient", () => {
  it("returns a Supabase client when given a valid URL and key", () => {
    const client = createSupabaseClient("https://example.supabase.co", "anon-key");

    expect(client).toBeDefined();
    expect(client.auth).toBeDefined();
  });

  it("throws when the URL is empty", () => {
    expect(() => createSupabaseClient("", "anon-key")).toThrow();
  });
});

// A fake auth client whose session only appears once the anonymous sign in
// resolves, the way supabase-js behaves when two callers race.
const raceClient = () => {
  let session: { user: { id: string } } | null = null;
  let minted = 0;
  const auth = {
    getSession: vi.fn(async () => ({ data: { session }, error: null })),
    signInAnonymously: vi.fn(async () => {
      await Promise.resolve();
      minted += 1;
      session = { user: { id: `guest-${minted}` } };
      return { data: { session }, error: null };
    }),
  };
  return { client: { auth } as unknown as SupabaseClient<Database>, auth };
};

describe("ensureAnonymousSession", () => {
  it("shares one anonymous sign in between overlapping calls", async () => {
    const { client, auth } = raceClient();

    const [first, second] = await Promise.all([
      ensureAnonymousSession(client),
      ensureAnonymousSession(client),
    ]);

    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
    expect(first.userId).toBe("guest-1");
    expect(second.userId).toBe("guest-1");
  });

  it("signs in again on a later call once the earlier one settled and the session is gone", async () => {
    const { client, auth } = raceClient();
    await ensureAnonymousSession(client);
    auth.getSession.mockResolvedValueOnce({ data: { session: null }, error: null });

    await ensureAnonymousSession(client);

    expect(auth.signInAnonymously).toHaveBeenCalledTimes(2);
  });

  it("lets a later call retry after a failed sign in", async () => {
    const { client, auth } = raceClient();
    auth.signInAnonymously.mockResolvedValueOnce({
      data: { session: null },
      error: new Error("offline"),
    } as never);

    await expect(ensureAnonymousSession(client)).rejects.toThrow("offline");
    await expect(ensureAnonymousSession(client)).resolves.toEqual({ userId: "guest-1" });
  });
});
