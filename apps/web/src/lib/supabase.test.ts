// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

// Spec 0038 AC-6: TanStack Query owns retries for every client read, so the
// browser client sends a failed read once instead of four times (the built in
// 1s, 2s, 4s PostgREST retry), and a `retry: 1` error shows in about a second.

vi.mock("./supabase-env", () => ({
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_COOKIE_OPTIONS: {},
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("browser supabase client", () => {
  it("sends a failed read once, leaving retries to TanStack Query", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn<typeof fetch>(async () => {
      throw new TypeError("Failed to fetch");
    });
    vi.stubGlobal("fetch", fetchMock);
    const { supabase } = await import("./supabase");

    const read = supabase.from("user_preferences").select("theme").maybeSingle();
    await vi.advanceTimersByTimeAsync(10_000);
    const { error } = await read;

    expect(error).not.toBeNull();
    const restCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes("/rest/v1/user_preferences"),
    );
    expect(restCalls).toHaveLength(1);
  });
});
