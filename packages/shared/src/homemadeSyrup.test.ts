import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import {
  SYRUP_KINDS,
  SYRUP_KIND_LIST,
  daysBetween,
  deleteHomemadeBatch,
  homemadeBatchErrorFromPostgres,
  localToday,
  pantrySyrupFromRow,
  pastWindowSyrups,
  setHomemadeBatch,
  setIngredientSyrupKind,
  shiftIsoDate,
  syrupFreshness,
  syrupHasTypeChoice,
  syrupKindAdminErrorFromPostgres,
  syrupStateCounts,
  syrupVariantsFor,
  syrupWindowDays,
  validateMadeOn,
  withSyrupBatch,
  type PantrySyrup,
  type SyrupKind,
} from "./homemadeSyrup";

const MIGRATIONS_DIR = fileURLToPath(new URL("../../../supabase/migrations/", import.meta.url));

/** The newest migration that defines ingredients_syrup_kind_check (spec 0098 AC-4). */
function newestKindMigration(): string {
  const sqlOf = (name: string) => readFileSync(join(MIGRATIONS_DIR, name), "utf8");
  const file = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .reverse()
    .find((name) => /constraint ingredients_syrup_kind_check\s/.test(sqlOf(name)));
  if (!file) throw new Error("No migration defines ingredients_syrup_kind_check");
  return sqlOf(file);
}

/** The kinds that offer a rich type: the twin of the trigger rule (spec 0098 AC-4). */
const RICH_KINDS = ["simple", "honey"];

const TODAY = "2026-12-04";
const daysAgo = (days: number) => shiftIsoDate(TODAY, -days);

describe("SYRUP_KINDS", () => {
  it("matches the SQL syrup_kind check list exactly", () => {
    const sql = newestKindMigration();
    const match = /check \(syrup_kind in \(([^)]*)\)\)/.exec(sql);
    const sqlKinds = [...(match?.[1] ?? "").matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
    expect(sqlKinds).toEqual([...SYRUP_KIND_LIST]);
  });

  it("holds the spec's windows", () => {
    expect(syrupWindowDays("simple", "standard")).toBe(30);
    expect(syrupWindowDays("simple", "rich")).toBe(180);
    expect(syrupWindowDays("grenadine", "standard")).toBe(7);
    // AC-14: sourced in rationale.md, "Window sources".
    expect(syrupWindowDays("honey", "standard")).toBe(14);
    expect(syrupWindowDays("orgeat", "standard")).toBe(14);
    expect(syrupWindowDays("flavored", "standard")).toBe(7);
    // Spec 0098 AC-9: sourced in its rationale.md, "Window sources".
    expect(syrupWindowDays("honey", "rich")).toBe(28);
    expect(syrupWindowDays("shrub", "standard")).toBe(28);
  });

  it("pins the rich kinds to the trigger's rule", () => {
    const match = /new\.variant = 'rich' and v_kind not in \(([^)]*)\)/.exec(newestKindMigration());
    const triggerKinds = [...(match?.[1] ?? "").matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
    expect(triggerKinds).toEqual(RICH_KINDS);
    expect(SYRUP_KIND_LIST.filter((kind) => "rich" in SYRUP_KINDS[kind])).toEqual(RICH_KINDS);
  });

  it("offers rich, and the Type choice, only on simple and honey", () => {
    for (const kind of SYRUP_KIND_LIST) {
      const rich = RICH_KINDS.includes(kind);
      expect(syrupVariantsFor(kind)).toEqual(rich ? ["standard", "rich"] : ["standard"]);
      expect(syrupHasTypeChoice(kind)).toBe(rich);
    }
  });

  it("reads a variant the kind lacks as standard", () => {
    expect(syrupWindowDays("grenadine", "rich")).toBe(SYRUP_KINDS.grenadine.standard);
  });
});

describe("dates", () => {
  it("builds today from the local getters", () => {
    // 23:30 local on Dec 4: a UTC based date could already say Dec 5.
    expect(localToday(new Date(2026, 11, 4, 23, 30))).toBe("2026-12-04");
    expect(localToday(new Date(2026, 0, 1, 0, 0))).toBe("2026-01-01");
  });

  it("counts whole days across daylight saving and month ends", () => {
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
    expect(daysBetween("2026-10-31", "2026-11-02")).toBe(2);
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
    expect(daysBetween("2026-12-05", TODAY)).toBe(-1);
  });

  it("shifts dates by whole days", () => {
    expect(shiftIsoDate("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftIsoDate("2024-03-01", -1)).toBe("2024-02-29");
  });

  it("validates the date made strictly against the local today", () => {
    expect(validateMadeOn(TODAY, TODAY)).toBe("ok");
    expect(validateMadeOn(daysAgo(365), TODAY)).toBe("ok");
    expect(validateMadeOn(daysAgo(366), TODAY)).toBe("too_old");
    expect(validateMadeOn(shiftIsoDate(TODAY, 1), TODAY)).toBe("in_future");
    expect(validateMadeOn("", TODAY)).toBe("invalid_format");
    expect(validateMadeOn("2026-02-30", TODAY)).toBe("invalid_format");
    expect(validateMadeOn("12/04/2026", TODAY)).toBe("invalid_format");
  });
});

describe("syrupFreshness", () => {
  const stateAt = (age: number, kind: SyrupKind, variant: "standard" | "rich") =>
    syrupFreshness(daysAgo(age), kind, variant, TODAY).state;

  it("hits the shrub and rich honey boundaries (spec 0098 AC-2)", () => {
    for (const [kind, variant] of [
      ["shrub", "standard"],
      ["honey", "rich"],
    ] as const) {
      expect([21, 22, 27, 28].map((age) => stateAt(age, kind, variant))).toEqual([
        "fresh",
        "use_soon",
        "use_soon",
        "past",
      ]);
    }
    expect(stateAt(14, "honey", "standard")).toBe("past");
  });

  it("hits the grenadine boundaries", () => {
    expect([4, 5, 6, 7].map((age) => stateAt(age, "grenadine", "standard"))).toEqual([
      "fresh",
      "use_soon",
      "use_soon",
      "past",
    ]);
  });

  it("hits the rich simple boundaries", () => {
    expect(stateAt(143, "simple", "rich")).toBe("fresh");
    expect(stateAt(144, "simple", "rich")).toBe("use_soon");
    expect(stateAt(179, "simple", "rich")).toBe("use_soon");
    expect(stateAt(180, "simple", "rich")).toBe("past");
  });

  it("hits the 1:1 simple boundaries", () => {
    expect(stateAt(23, "simple", "standard")).toBe("fresh");
    expect(stateAt(24, "simple", "standard")).toBe("use_soon");
    expect(stateAt(25, "simple", "standard")).toBe("use_soon");
    expect(stateAt(30, "simple", "standard")).toBe("past");
  });

  it("reports age, window, and days left", () => {
    expect(syrupFreshness(daysAgo(9), "grenadine", "standard", TODAY)).toEqual({
      state: "past",
      ageDays: 9,
      windowDays: 7,
      daysLeft: -2,
    });
  });

  it("clamps a date one day ahead to made today", () => {
    expect(syrupFreshness(shiftIsoDate(TODAY, 1), "simple", "standard", TODAY)).toMatchObject({
      ageDays: 0,
      state: "fresh",
      daysLeft: 30,
    });
  });
});

describe("pantrySyrupFromRow", () => {
  it("is null for a null or unknown kind (AC-18)", () => {
    expect(pantrySyrupFromRow({ syrup_kind: null, made_on: null, variant: null })).toBeNull();
    expect(
      pantrySyrupFromRow({ syrup_kind: "cordial", made_on: TODAY, variant: "standard" }),
    ).toBeNull();
  });

  it("tracks shrub and keeps a rich honey batch (spec 0098)", () => {
    expect(
      pantrySyrupFromRow({ syrup_kind: "shrub", made_on: TODAY, variant: "standard" }),
    ).toEqual({ kind: "shrub", batch: { madeOn: TODAY, variant: "standard" } });
    expect(
      pantrySyrupFromRow({ syrup_kind: "honey", made_on: TODAY, variant: "rich" })?.batch,
    ).toEqual({ madeOn: TODAY, variant: "rich" });
  });

  it("has a null batch when there is no date", () => {
    expect(pantrySyrupFromRow({ syrup_kind: "honey", made_on: null, variant: null })).toEqual({
      kind: "honey",
      batch: null,
    });
  });

  it("keeps a valid variant and reads an invalid one as standard", () => {
    expect(
      pantrySyrupFromRow({ syrup_kind: "simple", made_on: TODAY, variant: "rich" })?.batch,
    ).toEqual({ madeOn: TODAY, variant: "rich" });
    expect(
      pantrySyrupFromRow({ syrup_kind: "grenadine", made_on: TODAY, variant: "rich" })?.batch,
    ).toEqual({ madeOn: TODAY, variant: "standard" });
  });
});

type Row = { ingredientId: string; name: string; syrup: PantrySyrup | null };

const tracked = (id: string, name: string, kind: PantrySyrup["kind"], age: number): Row => ({
  ingredientId: id,
  name,
  syrup: { kind, batch: { madeOn: daysAgo(age), variant: "standard" } },
});

describe("list helpers", () => {
  const rows: readonly Row[] = [
    { ingredientId: "vodka", name: "Vodka", syrup: null },
    { ingredientId: "honey", name: "Honey Syrup", syrup: { kind: "honey", batch: null } },
    tracked("simple", "Simple Syrup", "simple", 31),
    tracked("grenadine", "Grenadine", "grenadine", 9),
    tracked("orgeat", "Orgeat", "orgeat", 16),
    tracked("flavored", "Mint Syrup", "flavored", 6),
  ];

  it("lists past window syrups most overdue first, then by name", () => {
    expect(pastWindowSyrups(rows, TODAY).map((entry) => entry.item.ingredientId)).toEqual([
      "grenadine",
      "orgeat",
      "simple",
    ]);
    expect(
      pastWindowSyrups(
        [tracked("b", "Beta", "grenadine", 8), tracked("a", "Alpha", "grenadine", 8)],
        TODAY,
      ).map((entry) => entry.item.name),
    ).toEqual(["Alpha", "Beta"]);
  });

  it("counts past and use soon syrups", () => {
    expect(syrupStateCounts(rows, TODAY)).toEqual({ pastCount: 3, soonCount: 1 });
  });

  it("patches only the one row's batch, without mutating", () => {
    const batch = { madeOn: TODAY, variant: "standard" } as const;
    const next = withSyrupBatch(rows, "grenadine", batch);
    expect(next.find((row) => row.ingredientId === "grenadine")?.syrup?.batch).toEqual(batch);
    expect(rows.find((row) => row.ingredientId === "grenadine")?.syrup?.batch?.madeOn).toBe(
      daysAgo(9),
    );
    expect(next.filter((row, index) => row !== rows[index])).toHaveLength(1);
    expect(withSyrupBatch(rows, "vodka", batch)[0]).toBe(rows[0]);
  });
});

describe("homemadeBatchErrorFromPostgres", () => {
  it("maps each AC-10 rejection", () => {
    expect(homemadeBatchErrorFromPostgres({ code: "23503", message: "fk" })).toBe("not_in_pantry");
    expect(homemadeBatchErrorFromPostgres({ code: "23514", message: "not_a_syrup" })).toBe(
      "not_a_syrup",
    );
    expect(homemadeBatchErrorFromPostgres({ code: "23514", message: "invalid_variant" })).toBe(
      "invalid_variant",
    );
    expect(homemadeBatchErrorFromPostgres({ code: "23514", message: "invalid_date" })).toBe(
      "invalid_date",
    );
    expect(
      homemadeBatchErrorFromPostgres({
        code: "23514",
        message:
          'new row for relation "homemade_batches" violates check constraint "homemade_batches_variant_check"',
      }),
    ).toBe("invalid_variant");
    expect(homemadeBatchErrorFromPostgres({ code: "23514", message: "other" })).toBe("unknown");
    expect(homemadeBatchErrorFromPostgres({ code: "42501", message: "rls" })).toBe("unknown");
  });
});

function fakeClient({
  userId = "user-1",
  error = null,
}: {
  userId?: string | null;
  error?: { code: string; message: string } | null;
}) {
  const upsert = vi.fn().mockResolvedValue({ error });
  const eq = vi.fn().mockResolvedValue({ error });
  const del = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ upsert, delete: del }));
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: userId ? { user: { id: userId } } : null },
        error: null,
      }),
    },
    from,
  } as unknown as SupabaseClient<Database>;
  return { client, from, upsert, eq };
}

describe("writes", () => {
  it("upserts the session's batch with the default variant", async () => {
    const { client, from, upsert } = fakeClient({});
    await expect(
      setHomemadeBatch(client, { ingredientId: "ing-1", madeOn: TODAY }),
    ).resolves.toEqual({ ok: true });
    expect(from).toHaveBeenCalledWith("homemade_batches");
    expect(upsert).toHaveBeenCalledWith(
      { user_id: "user-1", ingredient_id: "ing-1", made_on: TODAY, variant: "standard" },
      { onConflict: "user_id,ingredient_id" },
    );
  });

  it("returns the mapped error instead of throwing", async () => {
    const { client } = fakeClient({ error: { code: "23514", message: "invalid_date" } });
    await expect(
      setHomemadeBatch(client, { ingredientId: "ing-1", madeOn: "2020-01-01" }),
    ).resolves.toMatchObject({ ok: false, error: "invalid_date" });
  });

  it("returns no_session without a session", async () => {
    const { client, upsert } = fakeClient({ userId: null });
    await expect(
      setHomemadeBatch(client, { ingredientId: "ing-1", madeOn: TODAY }),
    ).resolves.toEqual({ ok: false, error: "no_session" });
    expect(upsert).not.toHaveBeenCalled();
  });

  it("deletes by ingredient", async () => {
    const { client, eq } = fakeClient({});
    await expect(deleteHomemadeBatch(client, "ing-1")).resolves.toEqual({ ok: true });
    expect(eq).toHaveBeenCalledWith("ingredient_id", "ing-1");
  });
});

describe("setIngredientSyrupKind", () => {
  const rpcClient = (error: { code: string; message: string } | null) => {
    const rpc = vi.fn().mockResolvedValue({ error });
    return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
  };

  it("calls the admin RPC, passing null to clear", async () => {
    const { client, rpc } = rpcClient(null);
    await expect(setIngredientSyrupKind(client, "ing-1", null)).resolves.toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("admin_set_ingredient_syrup_kind", {
      p_ingredient_id: "ing-1",
      p_kind: null,
    });
  });

  it("maps each raised key and falls back to unknown", async () => {
    for (const key of ["not_admin", "invalid_kind", "not_found"] as const) {
      const { client } = rpcClient({ code: "P0001", message: key });
      await expect(setIngredientSyrupKind(client, "ing-1", "honey")).resolves.toMatchObject({
        ok: false,
        error: key,
      });
    }
    expect(syrupKindAdminErrorFromPostgres({ message: "boom" })).toBe("unknown");
  });
});
