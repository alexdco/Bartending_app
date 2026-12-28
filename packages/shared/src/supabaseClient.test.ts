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

  // Spec 0038 AC-6: TanStack Query owns retries, so a failed read is one
  // request, not four (the built in 1s, 2s, 4s PostgREST retry).
  it("sends a failed read once, leaving retries to the caller", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn<typeof fetch>(async () => {
      throw new TypeError("Failed to fetch");
    });
    vi.stubGlobal("fetch", fetchMock);
    try {
      const client = createSupabaseClient("https://example.supabase.co", "anon-key");
      const read = client.from("user_preferences").select("theme").maybeSingle();
      await vi.advanceTimersByTimeAsync(10_000);
      const { error } = await read;

      expect(error).not.toBeNull();
      const restCalls = fetchMock.mock.calls.filter(([url]) =>
        String(url).includes("/rest/v1/user_preferences"),
      );
      expect(restCalls).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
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
