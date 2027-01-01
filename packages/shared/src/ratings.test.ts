import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import {
  fetchMyRating,
  fetchRatingSummary,
  isValidRatingScore,
  ratingDisplay,
  RATING_AVERAGE_FORMAT,
  submitRating,
  type RatingScore,
} from "./ratings";

// The Supabase client is the network boundary: each fake answers only the
// call chain the helper under test makes, and records what it was asked.
interface FakeClientOptions {
  readonly rpcResult?: { data: unknown; error: unknown };
  readonly selectResult?: { data: unknown; error: unknown };
  readonly session?: { user: { id: string } } | null;
  readonly sessionError?: unknown;
  readonly upsertError?: unknown;
}

const fakeClient = (options: FakeClientOptions = {}) => {
  const rpcSingle = vi.fn().mockResolvedValue(options.rpcResult ?? { data: null, error: null });
  const rpc = vi.fn(() => ({ single: rpcSingle }));
  const maybeSingle = vi
    .fn()
    .mockResolvedValue(options.selectResult ?? { data: null, error: null });
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const upsert = vi.fn().mockResolvedValue({ error: options.upsertError ?? null });
  const from = vi.fn(() => ({ select, upsert }));
  const getSession = vi.fn().mockResolvedValue({
    data: { session: options.session === undefined ? null : options.session },
    error: options.sessionError ?? null,
  });
  const client = { rpc, from, auth: { getSession } } as unknown as SupabaseClient<Database>;
  return { client, rpc, from, select, eq, upsert, getSession };
};

const RECIPE = "recipe-1";
const SIGNED_IN = { user: { id: "user-1" } };

describe("isValidRatingScore", () => {
  it("accepts integers 1 through 5", () => {
    expect(isValidRatingScore(1)).toBe(true);
    expect(isValidRatingScore(3)).toBe(true);
    expect(isValidRatingScore(5)).toBe(true);
  });

  it("rejects out of range scores", () => {
    expect(isValidRatingScore(0)).toBe(false);
    expect(isValidRatingScore(6)).toBe(false);
  });

  it("rejects non integer scores", () => {
    expect(isValidRatingScore(3.5)).toBe(false);
  });
});

describe("ratingDisplay (spec 0038 AC-7)", () => {
  const formatIn = (locale: string) => (average: number) =>
    new Intl.NumberFormat(locale, RATING_AVERAGE_FORMAT).format(average);

  it("shows no stars for zero ratings", () => {
    expect(ratingDisplay({ average: null, count: 0 }, formatIn("en"))).toEqual({ kind: "none" });
  });

  it("shows no stars before the summary loads", () => {
    expect(ratingDisplay(undefined, formatIn("en"))).toEqual({ kind: "none" });
  });

  it("formats a single rating to one decimal", () => {
    expect(ratingDisplay({ average: 5, count: 1 }, formatIn("en"))).toEqual({
      kind: "rated",
      average: "5.0",
      count: 1,
    });
  });

  it("formats many ratings with the locale's decimal separator", () => {
    expect(ratingDisplay({ average: 4.1666, count: 3 }, formatIn("en"))).toEqual({
      kind: "rated",
      average: "4.2",
      count: 3,
    });
    expect(ratingDisplay({ average: 4.1666, count: 3 }, formatIn("es"))).toEqual({
      kind: "rated",
      average: "4,2",
      count: 3,
    });
  });
});

describe("fetchRatingSummary", () => {
  it("asks recipe_rating_summary for the one recipe and returns its average and count (AC-4)", async () => {
    const fake = fakeClient({ rpcResult: { data: { average: 4.5, count: 2 }, error: null } });

    const summary = await fetchRatingSummary(fake.client, RECIPE);

    expect(fake.rpc).toHaveBeenCalledWith("recipe_rating_summary", { p_recipe_id: RECIPE });
    expect(summary).toEqual({ average: 4.5, count: 2 });
  });

  it("reads an unrated recipe as no average and a zero count, never an average of zero (AC-5)", async () => {
    const fake = fakeClient({ rpcResult: { data: { average: null, count: 0 }, error: null } });

    await expect(fetchRatingSummary(fake.client, RECIPE)).resolves.toEqual({
      average: null,
      count: 0,
    });
  });

  it("falls back to no average and a zero count when the function returns no row (AC-5)", async () => {
    const fake = fakeClient({ rpcResult: { data: null, error: null } });

    await expect(fetchRatingSummary(fake.client, RECIPE)).resolves.toEqual({
      average: null,
      count: 0,
    });
  });

  it("throws the Supabase error so the query shows its error state", async () => {
    const failure = { code: "PGRST301", message: "JWT expired" };
    const fake = fakeClient({ rpcResult: { data: null, error: failure } });

    await expect(fetchRatingSummary(fake.client, RECIPE)).rejects.toBe(failure);
  });
});

describe("fetchMyRating", () => {
  it("reads the viewer's own score for the recipe so the picker is pre filled (AC-4)", async () => {
    const fake = fakeClient({ selectResult: { data: { score: 4 }, error: null } });

    const mine = await fetchMyRating(fake.client, RECIPE);

    expect(fake.from).toHaveBeenCalledWith("ratings");
    expect(fake.select).toHaveBeenCalledWith("score");
    expect(fake.eq).toHaveBeenCalledWith("recipe_id", RECIPE);
    expect(mine).toBe(4);
  });

  it("returns null when the viewer has not rated the recipe", async () => {
    const fake = fakeClient({ selectResult: { data: null, error: null } });

    await expect(fetchMyRating(fake.client, RECIPE)).resolves.toBeNull();
  });

  it("throws the Supabase error", async () => {
    const failure = { code: "42501", message: "permission denied" };
    const fake = fakeClient({ selectResult: { data: null, error: failure } });

    await expect(fetchMyRating(fake.client, RECIPE)).rejects.toBe(failure);
  });
});

describe("submitRating", () => {
  it("upserts one row keyed on user and recipe, so a new score replaces the old one (AC-1, AC-2)", async () => {
    const fake = fakeClient({ session: SIGNED_IN });

    await submitRating(fake.client, RECIPE, 4);

    expect(fake.from).toHaveBeenCalledWith("ratings");
    expect(fake.upsert).toHaveBeenCalledTimes(1);
    expect(fake.upsert).toHaveBeenCalledWith(
      { user_id: "user-1", recipe_id: RECIPE, score: 4 },
      { onConflict: "user_id,recipe_id" },
    );
  });

  it("takes the user id from the session, never from the caller", async () => {
    const fake = fakeClient({ session: { user: { id: "session-user" } } });

    await submitRating(fake.client, RECIPE, 5);

    expect(fake.upsert.mock.calls[0]?.[0]).toMatchObject({ user_id: "session-user" });
  });

  it.each([0, 6, 2.5, -1, Number.NaN])(
    "rejects the score %s before any network call (AC-9)",
    async (score) => {
      const fake = fakeClient({ session: SIGNED_IN });

      await expect(submitRating(fake.client, RECIPE, score as RatingScore)).rejects.toThrow(
        "Rating score must be an integer between 1 and 5.",
      );
      expect(fake.getSession).not.toHaveBeenCalled();
      expect(fake.upsert).not.toHaveBeenCalled();
    },
  );

  it("refuses to write without a session (AC-3)", async () => {
    const fake = fakeClient({ session: null });

    await expect(submitRating(fake.client, RECIPE, 5)).rejects.toThrow(
      "No active session; cannot submit a rating.",
    );
    expect(fake.upsert).not.toHaveBeenCalled();
  });

  it("throws the session error without writing", async () => {
    const failure = new Error("session lookup failed");
    const fake = fakeClient({ session: SIGNED_IN, sessionError: failure });

    await expect(submitRating(fake.client, RECIPE, 5)).rejects.toBe(failure);
    expect(fake.upsert).not.toHaveBeenCalled();
  });

  it("throws the database error, such as an RLS refusal for a guest (AC-3)", async () => {
    const failure = {
      code: "42501",
      message: 'new row violates row-level security policy for table "ratings"',
    };
    const fake = fakeClient({ session: SIGNED_IN, upsertError: failure });

    await expect(submitRating(fake.client, RECIPE, 5)).rejects.toBe(failure);
  });
});
