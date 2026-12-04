import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import {
  NEUTRAL_TASTE_VALUES,
  TASTE_AXES,
  changedTastes,
  deleteTasteProfile,
  fetchTasteProfile,
  saveTasteProfile,
  tasteKey,
  tasteProfileFromRow,
  tasteProfileQueryKey,
  visibleTasteAxes,
  withTaste,
  type TasteValues,
} from "./tasteProfile";

const ROW = {
  user_id: "u1",
  sweet: -2,
  sour: 2,
  bitter: 0,
  boozy: 1,
  fruity: 0,
  refreshing: -1,
  creamy: 0,
  spicy: 0,
  updated_at: "2026-12-04T18:00:00Z",
};

interface FakeOptions {
  readonly signedIn?: boolean;
  readonly result?: { data: unknown; error: unknown };
}

/** A chainable stand in for `client.from("user_taste_profile")`. */
function fakeClient({ signedIn = true, result = { data: ROW, error: null } }: FakeOptions = {}) {
  const calls = {
    upsert: vi.fn(),
    delete: vi.fn(),
    eq: vi.fn(),
  };
  const chain = {
    select: () => chain,
    maybeSingle: () => Promise.resolve(result),
    single: () => Promise.resolve(result),
    upsert: (...args: unknown[]) => {
      calls.upsert(...args);
      return chain;
    },
    delete: () => {
      calls.delete();
      return chain;
    },
    eq: (...args: unknown[]) => {
      calls.eq(...args);
      return Promise.resolve(result);
    },
  };
  const client = {
    from: vi.fn(() => chain),
    auth: {
      getSession: () =>
        Promise.resolve({
          data: { session: signedIn ? { user: { id: "u1" } } : null },
          error: null,
        }),
    },
  } as unknown as SupabaseClient<Database>;
  return { client, calls };
}

describe("taste profile constants (spec 0081 AC-1)", () => {
  it("lists the eight tastes in quiz order, Strong stored as boozy", () => {
    expect(TASTE_AXES).toEqual([
      "sweet",
      "sour",
      "bitter",
      "boozy",
      "fruity",
      "refreshing",
      "creamy",
      "spicy",
    ]);
  });

  it("starts every taste at Neutral", () => {
    expect(Object.values(NEUTRAL_TASTE_VALUES)).toEqual(TASTE_AXES.map(() => 0));
  });
});

describe("visibleTasteAxes (AC-9)", () => {
  it("hides Strong only in mocktails only mode", () => {
    expect(visibleTasteAxes(false)).toEqual(TASTE_AXES);
    expect(visibleTasteAxes(true)).not.toContain("boozy");
    expect(visibleTasteAxes(true)).toHaveLength(7);
  });
});

describe("withTaste and changedTastes (AC-4, AC-22)", () => {
  it("changes one taste without touching the others", () => {
    const next = withTaste(NEUTRAL_TASTE_VALUES, "sour", 2);
    expect(next.sour).toBe(2);
    expect(NEUTRAL_TASTE_VALUES.sour).toBe(0);
    expect(changedTastes(NEUTRAL_TASTE_VALUES, next)).toEqual(["sour"]);
  });

  it("reports nothing when nothing changed, and quiz order otherwise", () => {
    expect(changedTastes(NEUTRAL_TASTE_VALUES, { ...NEUTRAL_TASTE_VALUES })).toEqual([]);
    const next: TasteValues = { ...NEUTRAL_TASTE_VALUES, spicy: 1, sweet: -1 };
    expect(changedTastes(NEUTRAL_TASTE_VALUES, next)).toEqual(["sweet", "spicy"]);
  });
});

describe("query keys (AC-21)", () => {
  it("keys the profile per user", () => {
    expect(tasteProfileQueryKey("u1")).toEqual(["taste-profile", "u1"]);
    expect(tasteProfileQueryKey(undefined)).toEqual(["taste-profile", null]);
  });

  it("uses updated_at as the tasteKey, or 'none'", () => {
    expect(tasteKey(null)).toBe("none");
    expect(tasteKey(undefined)).toBe("none");
    expect(tasteKey(tasteProfileFromRow(ROW))).toBe(ROW.updated_at);
  });
});

describe("tasteProfileFromRow", () => {
  it("maps every column", () => {
    expect(tasteProfileFromRow(ROW)).toEqual({
      values: {
        sweet: -2,
        sour: 2,
        bitter: 0,
        boozy: 1,
        fruity: 0,
        refreshing: -1,
        creamy: 0,
        spicy: 0,
      },
      updatedAt: ROW.updated_at,
    });
  });

  it("reads an out of range value as Neutral", () => {
    expect(tasteProfileFromRow({ ...ROW, sour: 7 }).values.sour).toBe(0);
  });
});

describe("fetchTasteProfile (AC-3)", () => {
  it("returns the profile", async () => {
    const { client } = fakeClient();
    const result = await fetchTasteProfile(client);
    expect(result).toEqual({ ok: true, value: tasteProfileFromRow(ROW) });
  });

  it("returns null when there is no row", async () => {
    const { client } = fakeClient({ result: { data: null, error: null } });
    expect(await fetchTasteProfile(client)).toEqual({ ok: true, value: null });
  });

  it("returns an explicit error, never a null profile, when the read fails", async () => {
    const cause = { code: "500" };
    const { client } = fakeClient({ result: { data: null, error: cause } });
    expect(await fetchTasteProfile(client)).toEqual({ ok: false, error: "unknown", cause });
  });
});

describe("saveTasteProfile (AC-3, AC-4)", () => {
  it("upserts all eight values for the caller on user_id", async () => {
    const { client, calls } = fakeClient();
    const values: TasteValues = { ...NEUTRAL_TASTE_VALUES, sour: 2, sweet: -2 };
    const result = await saveTasteProfile(client, values);
    expect(result.ok).toBe(true);
    expect(calls.upsert).toHaveBeenCalledWith(
      { user_id: "u1", ...values },
      { onConflict: "user_id" },
    );
  });

  it("rejects an out of range value before calling the server", async () => {
    const { client, calls } = fakeClient();
    const values = { ...NEUTRAL_TASTE_VALUES, sour: 3 } as unknown as TasteValues;
    const result = await saveTasteProfile(client, values);
    expect(result).toMatchObject({ ok: false, error: "invalid_values" });
    expect(calls.upsert).not.toHaveBeenCalled();
  });

  it("returns no_session without a session", async () => {
    const { client, calls } = fakeClient({ signedIn: false });
    expect(await saveTasteProfile(client, NEUTRAL_TASTE_VALUES)).toEqual({
      ok: false,
      error: "no_session",
    });
    expect(calls.upsert).not.toHaveBeenCalled();
  });

  it("maps a check violation to invalid_values", async () => {
    const cause = { code: "23514" };
    const { client } = fakeClient({ result: { data: null, error: cause } });
    expect(await saveTasteProfile(client, NEUTRAL_TASTE_VALUES)).toEqual({
      ok: false,
      error: "invalid_values",
      cause,
    });
  });
});

describe("deleteTasteProfile (AC-5)", () => {
  it("deletes the caller's row", async () => {
    const { client, calls } = fakeClient({ result: { data: null, error: null } });
    expect(await deleteTasteProfile(client)).toEqual({ ok: true, value: null });
    expect(calls.delete).toHaveBeenCalled();
    expect(calls.eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("returns an explicit error when the delete fails", async () => {
    const cause = { code: "500" };
    const { client } = fakeClient({ result: { data: null, error: cause } });
    expect(await deleteTasteProfile(client)).toEqual({ ok: false, error: "unknown", cause });
  });
});
