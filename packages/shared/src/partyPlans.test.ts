import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import {
  addPartyPlanDrink,
  addToPartyAsMocktail,
  addToPartyOutcome,
  fetchSharedPartyPlan,
  partyPlanErrorReason,
  partyPlanSharingError,
  setPartyPlanSharing,
  updatePartyPlanDrink,
} from "./partyPlans";

const TOKEN = "abcdefghijklmnopqrstuv";
const PLAN = "11111111-1111-4111-8111-111111111111";
const R1 = "22222222-2222-4222-8222-222222222222";
const R2 = "33333333-3333-4333-8333-333333333333";

function rpcClient(result: { data: unknown; error: { code?: string; message: string } | null }) {
  const rpc = vi.fn().mockResolvedValue(result);
  return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
}

describe("partyPlanErrorReason (spec 0089 additions)", () => {
  it("maps the sharing errors raised as P0001", () => {
    expect(partyPlanErrorReason({ code: "P0001", message: "sign_in_required" })).toBe(
      "sign_in_required",
    );
    expect(partyPlanErrorReason({ code: "P0001", message: "invalid_action" })).toBe(
      "invalid_action",
    );
    expect(partyPlanErrorReason({ code: "P0001", message: "not_found" })).toBe("not_found");
  });

  it("keeps the existing limit and gone mappings", () => {
    expect(partyPlanErrorReason({ code: "P0001", message: "party_plan_drink_limit" })).toBe(
      "drink_limit",
    );
    expect(partyPlanErrorReason({ code: "P0001", message: "party_plan_limit" })).toBe("plan_limit");
    expect(partyPlanErrorReason({ code: "P0002", message: "party plan not found" })).toBe(
      "not_found",
    );
  });
});

describe("partyPlanSharingError", () => {
  it("narrows anything unexpected to unknown", () => {
    expect(partyPlanSharingError({ code: "P0001", message: "party_plan_limit" })).toBe("unknown");
    expect(partyPlanSharingError(new Error("network"))).toBe("unknown");
    expect(partyPlanSharingError({ code: "P0001", message: "not_found" })).toBe("not_found");
  });
});

describe("setPartyPlanSharing", () => {
  it("returns the token on success and null after disable (AC-1)", async () => {
    const { client, rpc } = rpcClient({ data: TOKEN, error: null });
    expect(await setPartyPlanSharing(client, PLAN, "enable")).toEqual({ ok: true, value: TOKEN });
    expect(rpc).toHaveBeenCalledWith("set_party_plan_sharing", {
      p_plan_id: PLAN,
      p_action: "enable",
    });

    const off = rpcClient({ data: null, error: null });
    expect(await setPartyPlanSharing(off.client, PLAN, "disable")).toEqual({
      ok: true,
      value: null,
    });
  });

  it("returns sign_in_required for a guest instead of throwing (AC-10)", async () => {
    const error = { code: "P0001", message: "sign_in_required" };
    const { client } = rpcClient({ data: null, error });
    expect(await setPartyPlanSharing(client, PLAN, "enable")).toEqual({
      ok: false,
      error: "sign_in_required",
      cause: error,
    });
  });
});

describe("fetchSharedPartyPlan", () => {
  it("never makes a request for a malformed token (AC-6)", async () => {
    const { client, rpc } = rpcClient({ data: [], error: null });
    expect(await fetchSharedPartyPlan(client, "not-a-token")).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("returns null for zero rows (AC-6)", async () => {
    const { client } = rpcClient({ data: [], error: null });
    expect(await fetchSharedPartyPlan(client, TOKEN)).toBeNull();
  });

  it("throws on a server failure", async () => {
    const { client } = rpcClient({ data: null, error: { message: "boom" } });
    await expect(fetchSharedPartyPlan(client, TOKEN)).rejects.toMatchObject({ message: "boom" });
  });

  it("maps the row and its drinks into the owner's drink shape (AC-2)", async () => {
    const { client } = rpcClient({
      data: [
        {
          name: "Birthday",
          party_date: "2027-01-15",
          guest_count: 20,
          drinks_per_guest: 2,
          unit: "ml",
          owner_display_name: null,
          owned_plan_id: null,
          cover_recipe_id: R1,
          cover_name: "Margarita",
          cover_base_name: "Margarita",
          drinks: [
            {
              recipe_id: R1,
              created_at: "2026-12-01T10:00:00+00:00",
              servings_override: 12,
              dilution_level: "custom",
              custom_dilution_percent: 18.5,
              as_mocktail: true,
            },
            {
              recipe_id: R2,
              created_at: "2026-12-01T10:05:00+00:00",
              servings_override: null,
              dilution_level: null,
              custom_dilution_percent: null,
            },
            { recipe_id: 5 },
          ],
        },
      ],
      error: null,
    });

    expect(await fetchSharedPartyPlan(client, TOKEN)).toEqual({
      name: "Birthday",
      partyDate: "2027-01-15",
      guestCount: 20,
      drinksPerGuest: 2,
      unit: "ml",
      ownerDisplayName: null,
      ownedPlanId: null,
      cover: { id: R1, name: "Margarita", baseName: "Margarita" },
      drinks: [
        {
          recipeId: R1,
          createdAt: "2026-12-01T10:00:00+00:00",
          servingsOverride: 12,
          dilutionLevel: "custom",
          customDilutionPercent: 18.5,
          asMocktail: true,
        },
        {
          recipeId: R2,
          createdAt: "2026-12-01T10:05:00+00:00",
          servingsOverride: null,
          dilutionLevel: null,
          customDilutionPercent: null,
          // Spec 0097: a drink without the field reads as false.
          asMocktail: false,
        },
      ],
    });
  });

  it("falls back to oz for an unknown unit and no cover when none is available", async () => {
    const { client } = rpcClient({
      data: [
        {
          name: "Empty",
          party_date: null,
          guest_count: 1,
          drinks_per_guest: 1,
          unit: "gallons",
          owner_display_name: "Sam",
          owned_plan_id: PLAN,
          cover_recipe_id: null,
          cover_name: null,
          cover_base_name: null,
          drinks: [],
        },
      ],
      error: null,
    });
    expect(await fetchSharedPartyPlan(client, TOKEN)).toMatchObject({
      unit: "oz",
      cover: null,
      drinks: [],
      ownerDisplayName: "Sam",
      ownedPlanId: PLAN,
    });
  });
});

function tableClient(selectData: unknown[] = [{ recipe_id: R1 }]) {
  const select = vi.fn().mockResolvedValue({ data: selectData, error: null });
  const upsert = vi.fn(() => ({ select }));
  const eqRecipe = vi.fn().mockResolvedValue({ error: null });
  const eqPlan = vi.fn(() => ({ eq: eqRecipe }));
  const update = vi.fn(() => ({ eq: eqPlan }));
  const from = vi.fn(() => ({ upsert, update }));
  return { client: { from } as unknown as SupabaseClient<Database>, upsert, update };
}

describe("party drink as_mocktail (spec 0097 AC-11, AC-16)", () => {
  it("adds without as_mocktail by default, so a plain add is unchanged", async () => {
    const { client, upsert } = tableClient();
    await expect(addPartyPlanDrink(client, PLAN, R1)).resolves.toBe(true);
    expect(upsert).toHaveBeenCalledWith(
      { plan_id: PLAN, recipe_id: R1 },
      { onConflict: "plan_id,recipe_id", ignoreDuplicates: true },
    );
  });

  it("adds as a mocktail when asked, and reports an existing drink as not inserted", async () => {
    const { client, upsert } = tableClient([]);
    await expect(addPartyPlanDrink(client, PLAN, R1, { asMocktail: true })).resolves.toBe(false);
    expect(upsert).toHaveBeenCalledWith(
      { plan_id: PLAN, recipe_id: R1, as_mocktail: true },
      { onConflict: "plan_id,recipe_id", ignoreDuplicates: true },
    );
  });

  it("updates only as_mocktail when that is the patch", async () => {
    const { client, update } = tableClient();
    await updatePartyPlanDrink(client, PLAN, R1, { asMocktail: false });
    expect(update).toHaveBeenCalledWith({ as_mocktail: false });
  });
});

describe("add to party outcome (spec 0097 AC-16)", () => {
  it("switch off: sends no mocktail and always reads as added, as before", () => {
    const off = { mocktailOn: false, fullVersion: true };
    expect(addToPartyAsMocktail(off)).toBe(false);
    expect(addToPartyOutcome(off, true)).toBe("added");
    expect(addToPartyOutcome(off, false)).toBe("added");
  });

  it("switch on with a full mocktail version: adds as mocktail", () => {
    const full = { mocktailOn: true, fullVersion: true };
    expect(addToPartyAsMocktail(full)).toBe(true);
    expect(addToPartyOutcome(full, true)).toBe("added");
  });

  it("switch on, lower alcohol only: adds the original and says so", () => {
    const lower = { mocktailOn: true, fullVersion: false };
    expect(addToPartyAsMocktail(lower)).toBe(false);
    expect(addToPartyOutcome(lower, true)).toBe("added_original");
  });

  it("switch on and already in the plan: nothing changed", () => {
    expect(addToPartyOutcome({ mocktailOn: true, fullVersion: true }, false)).toBe(
      "already_in_plan",
    );
  });
});
