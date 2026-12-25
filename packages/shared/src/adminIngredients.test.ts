import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import {
  canSaveSelection,
  escapeLikePattern,
  parseAbvInput,
  setIngredientStrength,
  strengthFieldKind,
  selectionFromAllergens,
  toggleAllergen,
  toggleNone,
} from "./adminIngredients";

describe("selectionFromAllergens", () => {
  it("shows nothing checked for a row not reviewed yet", () => {
    expect(selectionFromAllergens(null)).toEqual({ none: false, allergens: [] });
  });

  it("turns none on for a reviewed row with no allergens", () => {
    expect(selectionFromAllergens([])).toEqual({ none: true, allergens: [] });
  });

  it("checks the stored allergens", () => {
    expect(selectionFromAllergens(["milk"])).toEqual({ none: false, allergens: ["milk"] });
  });
});

describe("toggleAllergen and toggleNone (spec 0043 AC-11)", () => {
  it("turns none off when an allergen is checked, keeping ALLERGENS order", () => {
    const selection = toggleAllergen(
      toggleAllergen({ none: true, allergens: [] }, "sulfites"),
      "egg",
    );
    expect(selection).toEqual({ none: false, allergens: ["egg", "sulfites"] });
  });

  it("unchecks a checked allergen", () => {
    expect(toggleAllergen({ none: false, allergens: ["egg", "milk"] }, "egg")).toEqual({
      none: false,
      allergens: ["milk"],
    });
  });

  it("clears every allergen when none is checked", () => {
    expect(toggleNone({ none: false, allergens: ["egg", "milk"] })).toEqual({
      none: true,
      allergens: [],
    });
  });
});

describe("canSaveSelection", () => {
  it("allows saving only a reviewed state", () => {
    expect(canSaveSelection({ none: false, allergens: [] })).toBe(false);
    expect(canSaveSelection({ none: true, allergens: [] })).toBe(true);
    expect(canSaveSelection({ none: false, allergens: ["egg"] })).toBe(true);
  });
});

describe("escapeLikePattern", () => {
  it("escapes %, _, and backslash", () => {
    expect(escapeLikePattern("100%_a\\b")).toBe("100\\%\\_a\\\\b");
  });
});

describe("strengthFieldKind (spec 0078 AC-11)", () => {
  it("shows ABV for alcoholic categories, a role for the others, and nothing unclassified", () => {
    expect(strengthFieldKind("spirit")).toBe("abv");
    expect(strengthFieldKind("wine_beer")).toBe("abv");
    expect(strengthFieldKind("citrus")).toBe("volumeRole");
    expect(strengthFieldKind("other")).toBe("volumeRole");
    expect(strengthFieldKind(null)).toBe("unclassified");
  });
});

describe("parseAbvInput", () => {
  it("reads empty as clear, and whole or one decimal numbers from 0 to 100", () => {
    expect(parseAbvInput("  ")).toEqual({ ok: true, abv: null });
    expect(parseAbvInput("0")).toEqual({ ok: true, abv: 0 });
    expect(parseAbvInput("43.5")).toEqual({ ok: true, abv: 43.5 });
    expect(parseAbvInput("43,5")).toEqual({ ok: true, abv: 43.5 });
    expect(parseAbvInput("100")).toEqual({ ok: true, abv: 100 });
  });

  it("refuses out of range, two decimals, negatives, and text", () => {
    for (const text of ["100.1", "101", "40.25", "-1", "abc", "4e1", "."]) {
      expect(parseAbvInput(text)).toEqual({ ok: false });
    }
  });
});

describe("setIngredientStrength", () => {
  const id = "5b1f0c2e-3d4a-4b5c-8d6e-7f8091a2b3c4";
  function clientReturning(error: { code?: string; message: string } | null) {
    const rpc = vi.fn().mockResolvedValue({ data: null, error });
    return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
  }

  it("sends p_abv, omits it to clear, and sends p_volume_role", async () => {
    const { client, rpc } = clientReturning(null);
    expect(await setIngredientStrength(client, id, { abv: 43.5 })).toEqual({ ok: true });
    await setIngredientStrength(client, id, { abv: null });
    await setIngredientStrength(client, id, { volumeRole: "garnish" });
    expect(rpc.mock.calls).toEqual([
      ["admin_set_ingredient_strength", { p_id: id, p_abv: 43.5 }],
      ["admin_set_ingredient_strength", { p_id: id }],
      ["admin_set_ingredient_strength", { p_id: id, p_volume_role: "garnish" }],
    ]);
  });

  it.each([
    ["42501", "forbidden"],
    ["22023", "invalid"],
    ["P0002", "not_found"],
    [undefined, "network"],
  ] as const)("maps error code %s to %s", async (code, reason) => {
    const { client } = clientReturning({ code, message: "failed" });
    expect(await setIngredientStrength(client, id, { abv: 40 })).toEqual({ ok: false, reason });
  });
});
