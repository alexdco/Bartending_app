import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import {
  canOpenAdminRecipe,
  fetchAdminRecipeDetail,
  isChangedUpstream,
  loadedMethodPick,
  parseAdminMethodFilter,
  parseFameScore,
  orderExtraTools,
  shouldSetExtraTools,
  shouldSetMethod,
  toExtraTools,
  saveAdminRecipe,
  compactPairingSlots,
  pairingsChanged,
  setRecipeTranslationNotes,
  splitNameList,
  toAdminIngredientPayload,
  normalizeTagName,
  toFlavorProfilePayload,
  toTranslationNotesByLocale,
  validateAdminRecipeForm,
  type AdminRecipeFormValues,
} from "./adminRecipes";

describe("toAdminIngredientPayload (spec 0035 AC-8)", () => {
  it("parses each measure into amount_value and amount_unit", () => {
    expect(
      toAdminIngredientPayload([
        { name: " Rum ", measure: " 1 1/2 oz " },
        { name: "Bitters", measure: "2 dashes" },
        { name: "Mint", measure: null },
      ]),
    ).toEqual([
      {
        name: "Rum",
        measure: "1 1/2 oz",
        sortOrder: 0,
        amount_value: 1.5,
        amount_max_value: null,
        amount_unit: "oz",
      },
      // Counted units parse since spec 0054 AC-1.
      {
        name: "Bitters",
        measure: "2 dashes",
        sortOrder: 1,
        amount_value: 2,
        amount_max_value: null,
        amount_unit: "dash",
      },
      {
        name: "Mint",
        measure: null,
        sortOrder: 2,
        amount_value: null,
        amount_max_value: null,
        amount_unit: null,
      },
    ]);
  });

  it("gives identical amounts when an unchanged recipe is saved again", () => {
    const form = [{ name: "Gin", measure: "3 parts" }];
    expect(toAdminIngredientPayload(form)).toEqual(toAdminIngredientPayload(form));
  });

  // Spec 0056 AC-1: admin_upsert_recipe compares nullif(btrim(measure), '')
  // with the stored row, so an untrimmed imported measure saved unchanged
  // must arrive trimmed, and a blank one as null, or the save would lock it.
  it("sends a trimmed measure and null for a blank one, so an unchanged save never locks", () => {
    expect(
      toAdminIngredientPayload([
        { name: "Lime juice", measure: " 3/4 oz \n" },
        { name: "Soda water", measure: "   " },
      ]),
    ).toEqual([
      {
        name: "Lime Juice",
        measure: "3/4 oz",
        sortOrder: 0,
        amount_value: 0.75,
        amount_max_value: null,
        amount_unit: "oz",
      },
      {
        name: "Soda Water",
        measure: null,
        sortOrder: 1,
        amount_value: null,
        amount_max_value: null,
        amount_unit: null,
      },
    ]);
  });
});

describe("splitNameList", () => {
  it("splits on new lines and commas, dropping blanks, bullets, and repeats", () => {
    expect(splitNameList("Sweet, Creamy\r\n\n- Spicy\nsweet\n")).toEqual([
      "Sweet",
      "Creamy",
      "Spicy",
    ]);
  });

  it("keeps names with other punctuation whole", () => {
    expect(splitNameList("Coffee / Tea\nSweet & Sour")).toEqual(["Coffee / Tea", "Sweet & Sour"]);
  });

  it("returns a single name for one item", () => {
    expect(splitNameList("  Herbal  ")).toEqual(["Herbal"]);
  });
});

const formValues: AdminRecipeFormValues = {
  recipeId: null,
  name: "Margarita",
  instructions: "Shake with ice and strain.",
  glass: null,
  alcoholicStatus: "alcoholic",
  region: null,
  ingredients: [{ name: "Tequila", measure: "2 oz" }],
  tags: [],
  flavorProfile: null,
  method: "shake",
  setMethod: true,
  extraTools: [],
  setExtraTools: true,
  fameScore: "",
  drinkStyle: "sour",
  drinkStyleNote: "A tequila sour.",
  bartenderTip: "  Shake hard.  ",
  presentationTip: "",
  foodPairings: [null, null, null],
  loadedFoodPairings: [],
};

describe("validateAdminRecipeForm notes (spec 0043 AC-10)", () => {
  it("accepts empty notes and notes at the 240 limit", () => {
    expect(validateAdminRecipeForm({ ...formValues, bartenderTip: "🍋".repeat(240) })).toEqual([]);
    expect(
      validateAdminRecipeForm({
        ...formValues,
        drinkStyle: null,
        drinkStyleNote: "",
        bartenderTip: "",
      }),
    ).toEqual([]);
  });

  it("rejects a 241 character tip, an unknown family, and a sentence with no family", () => {
    expect(validateAdminRecipeForm({ ...formValues, presentationTip: "a".repeat(241) })).toEqual([
      { field: "presentationTip", reason: "too_long" },
    ]);
    expect(
      validateAdminRecipeForm({
        ...formValues,
        drinkStyle: "martini" as AdminRecipeFormValues["drinkStyle"],
      }),
    ).toEqual([{ field: "drinkStyle", reason: "invalid" }]);
    expect(validateAdminRecipeForm({ ...formValues, drinkStyle: null })).toEqual([
      { field: "drinkStyleNote", reason: "needs_style" },
    ]);
  });
});

describe("saveAdminRecipe notes (spec 0043 AC-10)", () => {
  const recipeId = "d6aa9b01-16e2-49e9-a02b-5386edd831a8";

  function clientWith(notesError: { message: string } | null) {
    const rpc = vi.fn((name: string) =>
      Promise.resolve(
        name === "admin_upsert_recipe"
          ? { data: recipeId, error: null }
          : { data: null, error: notesError },
      ),
    );
    return { rpc, client: { rpc } as unknown as SupabaseClient<Database> };
  }

  it("saves the recipe, then its trimmed notes, with blanks as null", async () => {
    const { rpc, client } = clientWith(null);

    await expect(saveAdminRecipe(client, formValues)).resolves.toEqual({
      data: { id: recipeId },
      error: null,
    });
    expect(rpc).toHaveBeenLastCalledWith("admin_set_recipe_notes", {
      p_recipe_id: recipeId,
      p_drink_style: "sour",
      p_drink_style_note: "A tequila sour.",
      p_bartender_tip: "Shake hard.",
      p_presentation_tip: null,
    });
  });

  it("returns notes_failed with the saved id when only the notes call fails", async () => {
    const { client } = clientWith({ message: "not authorized" });

    await expect(saveAdminRecipe(client, formValues)).resolves.toEqual({
      data: null,
      error: { reason: "notes_failed", id: recipeId, message: "not authorized" },
    });
  });

  it("saves nothing when the notes are invalid", async () => {
    const { rpc, client } = clientWith(null);

    const result = await saveAdminRecipe(client, { ...formValues, bartenderTip: "a".repeat(241) });
    expect(result.error?.reason).toBe("validation");
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("food pairings in the admin save (spec 0085 AC-9)", () => {
  const recipeId = "d6aa9b01-16e2-49e9-a02b-5386edd831a8";

  function clientWith(pairingsError: { message: string } | null) {
    const rpc = vi.fn((name: string) =>
      Promise.resolve(
        name === "admin_upsert_recipe"
          ? { data: recipeId, error: null }
          : name === "admin_set_recipe_pairings"
            ? { data: null, error: pairingsError }
            : { data: null, error: null },
      ),
    );
    return { rpc, client: { rpc } as unknown as SupabaseClient<Database> };
  }

  const rpcNames = (rpc: ReturnType<typeof vi.fn>) =>
    (rpc.mock.calls as unknown[][]).map(([name]) => name);

  it("compacts empty slots, keeping the filled slots in order", () => {
    expect(compactPairingSlots([null, "brie", "oysters"])).toEqual(["brie", "oysters"]);
    expect(compactPairingSlots(["brie", null, "oysters"])).toEqual(["brie", "oysters"]);
    expect(compactPairingSlots([null, null, null])).toEqual([]);
  });

  it("compares the ordered lists, so a reorder counts as a change", () => {
    expect(pairingsChanged(["brie", "oysters"], ["brie", "oysters"])).toBe(false);
    expect(pairingsChanged(["oysters", "brie"], ["brie", "oysters"])).toBe(true);
    expect(pairingsChanged([], ["brie", "oysters"])).toBe(true);
  });

  it("rejects exactly one food and saves nothing", async () => {
    const values = { ...formValues, foodPairings: [null, "brie", null] };
    expect(validateAdminRecipeForm(values)).toEqual([{ field: "foodPairings", reason: "count" }]);

    const { rpc, client } = clientWith(null);
    const result = await saveAdminRecipe(client, values);
    expect(result.error?.reason).toBe("validation");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("accepts 0, 2, or 3 foods", () => {
    for (const slots of [
      [null, null, null],
      ["brie", null, "oysters"],
      ["brie", "oysters", "salted_nuts"],
    ]) {
      expect(validateAdminRecipeForm({ ...formValues, foodPairings: slots })).toEqual([]);
    }
  });

  it("sends no pairing call when the picker is unchanged, so an unreviewed recipe stays unreviewed", async () => {
    const { rpc, client } = clientWith(null);
    await saveAdminRecipe(client, formValues);
    expect(rpcNames(rpc)).toEqual(["admin_upsert_recipe", "admin_set_recipe_notes"]);

    const loaded = {
      ...formValues,
      foodPairings: ["brie", "oysters", null],
      loadedFoodPairings: ["brie", "oysters"],
    };
    const second = clientWith(null);
    await saveAdminRecipe(second.client, loaded);
    expect(rpcNames(second.rpc)).not.toContain("admin_set_recipe_pairings");
  });

  it("sends the compacted ids after the notes when they changed", async () => {
    const { rpc, client } = clientWith(null);
    await expect(
      saveAdminRecipe(client, { ...formValues, foodPairings: [null, "oysters", "brie"] }),
    ).resolves.toEqual({ data: { id: recipeId }, error: null });
    expect(rpcNames(rpc)).toEqual([
      "admin_upsert_recipe",
      "admin_set_recipe_notes",
      "admin_set_recipe_pairings",
    ]);
    expect(rpc).toHaveBeenLastCalledWith("admin_set_recipe_pairings", {
      p_recipe_id: recipeId,
      p_food_ids: ["oysters", "brie"],
    });
  });

  it("sends an empty list when every slot is cleared on a recipe that had pairings", async () => {
    const { rpc, client } = clientWith(null);
    await saveAdminRecipe(client, { ...formValues, loadedFoodPairings: ["brie", "oysters"] });
    expect(rpc).toHaveBeenLastCalledWith("admin_set_recipe_pairings", {
      p_recipe_id: recipeId,
      p_food_ids: [],
    });
  });

  it("returns pairings_failed with the saved id when only the pairing call fails", async () => {
    const { client } = clientWith({ message: "not authorized" });
    await expect(
      saveAdminRecipe(client, { ...formValues, foodPairings: ["brie", "oysters", null] }),
    ).resolves.toEqual({
      data: null,
      error: { reason: "pairings_failed", id: recipeId, message: "not authorized" },
    });
  });
});

describe("method picks (spec 0090)", () => {
  it("opens on the method, on No method for an admin mark, else on the placeholder", () => {
    expect(loadedMethodPick({ method: "stir", methodSource: "classifier" })).toBe("stir");
    expect(loadedMethodPick({ method: null, methodSource: "admin" })).toBe("none");
    expect(loadedMethodPick({ method: null, methodSource: null })).toBeNull();
  });

  it("sets the method unless the pick equals a loaded pick", () => {
    expect(shouldSetMethod("stir", "stir")).toBe(false);
    expect(shouldSetMethod("none", "none")).toBe(false);
    expect(shouldSetMethod("shake", "stir")).toBe(true);
    expect(shouldSetMethod("shake", null)).toBe(true);
  });

  it("reads the list filter from the URL, falling back to any (AC-7)", () => {
    expect(parseAdminMethodFilter("not_set")).toBe("not_set");
    expect(parseAdminMethodFilter("none")).toBe("none");
    expect(parseAdminMethodFilter("layer")).toBe("layer");
    expect(parseAdminMethodFilter("bogus")).toBe("any");
    expect(parseAdminMethodFilter(null)).toBe("any");
  });
});

describe("saveAdminRecipe method (spec 0054 AC-11)", () => {
  function upsertArgs(rpc: ReturnType<typeof vi.fn>) {
    const call = (rpc.mock.calls as unknown[][]).find(([name]) => name === "admin_upsert_recipe");
    return call?.[1] as Record<string, unknown>;
  }

  function client() {
    const rpc = vi.fn((name: string) =>
      Promise.resolve(
        name === "admin_upsert_recipe" ? { data: "id", error: null } : { data: null, error: null },
      ),
    );
    return { rpc, client: { rpc } as unknown as SupabaseClient<Database> };
  }

  it("always sends p_set_method with the picked method", async () => {
    const { rpc, client: c } = client();
    await saveAdminRecipe(c, { ...formValues, method: "stir" });
    expect(upsertArgs(rpc)).toMatchObject({ p_set_method: true, p_method: "stir" });
  });

  it("requires a pick: the placeholder is a field error and nothing is sent (spec 0090 AC-3)", async () => {
    const { rpc, client: c } = client();
    const values = { ...formValues, method: null };
    expect(validateAdminRecipeForm(values)).toEqual([{ field: "method", reason: "required" }]);
    expect((await saveAdminRecipe(c, values)).error?.reason).toBe("validation");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sends No method as 'none' (spec 0090 AC-2)", async () => {
    const { rpc, client: c } = client();
    await saveAdminRecipe(c, { ...formValues, method: "none" });
    expect(upsertArgs(rpc)).toMatchObject({ p_set_method: true, p_method: "none" });
  });

  it("sends p_set_method = false when the pick is unchanged (spec 0090 AC-3)", async () => {
    const { rpc, client: c } = client();
    await saveAdminRecipe(c, { ...formValues, method: "stir", setMethod: false });
    expect(upsertArgs(rpc)).toMatchObject({ p_set_method: false });
  });

  it("rejects an unknown method before the round trip", async () => {
    const { rpc, client: c } = client();
    const values = { ...formValues, method: "throw" as AdminRecipeFormValues["method"] };
    expect(validateAdminRecipeForm(values)).toEqual([{ field: "method", reason: "invalid" }]);
    expect((await saveAdminRecipe(c, values)).error?.reason).toBe("validation");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sends the canonical glass name (spec 0075 AC-1)", async () => {
    const { rpc, client: c } = client();
    await saveAdminRecipe(c, { ...formValues, glass: " HIGHBALL Glass " });
    expect(upsertArgs(rpc)).toMatchObject({ p_glass: "Highball glass" });
  });
});

describe("toFlavorProfilePayload (spec 0081 AC-20)", () => {
  it("passes null through, leaving the flavor profile unchanged", () => {
    expect(toFlavorProfilePayload(null)).toBeNull();
  });

  it("keeps an empty list, which clears the flavor profile", () => {
    expect(toFlavorProfilePayload([])).toEqual([]);
  });

  it("trims names, drops blanks, and keeps each axis", () => {
    expect(
      toFlavorProfilePayload([
        { name: " Zingy ", axis: "sour" },
        { name: "   ", axis: "sweet" },
        { name: "Tart", axis: null },
      ]),
    ).toEqual([
      { name: "Zingy", axis: "sour" },
      { name: "Tart", axis: null },
    ]);
  });

  it("removes repeats compared trimmed and lowercased, the first entry and axis win", () => {
    expect(
      toFlavorProfilePayload([
        { name: "Zingy", axis: "spicy" },
        { name: " ZINGY", axis: "creamy" },
        { name: "zingy ", axis: null },
      ]),
    ).toEqual([{ name: "Zingy", axis: "spicy" }]);
  });

  it("treats inner whitespace runs as one space, like tags.normalized_name", () => {
    expect(
      toFlavorProfilePayload([
        { name: "Lightly sweet", axis: "sweet" },
        { name: "lightly   sweet", axis: "sour" },
      ]),
    ).toEqual([{ name: "Lightly sweet", axis: "sweet" }]);
    expect(normalizeTagName("  Lightly \t  SWEET ")).toBe("lightly sweet");
  });
});

describe("saveAdminRecipe flavor profile (spec 0081 AC-20)", () => {
  it("sends name and axis objects as p_flavor_profile", async () => {
    const rpc = vi.fn((name: string) =>
      Promise.resolve(
        name === "admin_upsert_recipe" ? { data: "id", error: null } : { data: null, error: null },
      ),
    );
    const c = { rpc } as unknown as SupabaseClient<Database>;
    await saveAdminRecipe(c, {
      ...formValues,
      flavorProfile: [
        { name: " Zingy ", axis: "sour" },
        { name: "zingy", axis: "sweet" },
      ],
    });
    const call = (rpc.mock.calls as unknown[][]).find(([name]) => name === "admin_upsert_recipe");
    expect(call?.[1]).toMatchObject({ p_flavor_profile: [{ name: "Zingy", axis: "sour" }] });
  });

  it("sends null when the flavor profile is untouched", async () => {
    const rpc = vi.fn((name: string) =>
      Promise.resolve(
        name === "admin_upsert_recipe" ? { data: "id", error: null } : { data: null, error: null },
      ),
    );
    const c = { rpc } as unknown as SupabaseClient<Database>;
    await saveAdminRecipe(c, formValues);
    const call = (rpc.mock.calls as unknown[][]).find(([name]) => name === "admin_upsert_recipe");
    expect(call?.[1]).toMatchObject({ p_flavor_profile: null });
  });
});

describe("toTranslationNotesByLocale (spec 0045 AC-11)", () => {
  it("gives every non English locale an entry, null where no row exists", () => {
    const notes = { drink_style_note: "Nota", bartender_tip: null, presentation_tip: null };
    expect(toTranslationNotesByLocale([{ locale: "es", ...notes }])).toEqual({
      es: notes,
      pt: null,
      fr: null,
      ru: null,
      hi: null,
      ja: null,
      ko: null,
      zh: null,
    });
  });
});

describe("setRecipeTranslationNotes (spec 0045 AC-11)", () => {
  const notes = { drink_style_note: " Nota ", bartender_tip: "  ", presentation_tip: null };
  const clientReturning = (error: { code: string; message: string } | null) => {
    const rpc = vi.fn().mockResolvedValue({ error });
    return { rpc, client: { rpc } as unknown as SupabaseClient<Database> };
  };

  it("trims the notes and stores a blank as null", async () => {
    const { client, rpc } = clientReturning(null);
    const result = await setRecipeTranslationNotes(client, "recipe", "pt", notes);
    expect(result).toEqual({ data: true, error: null });
    expect(rpc).toHaveBeenCalledWith("admin_set_recipe_translation_notes", {
      p_recipe_id: "recipe",
      p_locale: "pt",
      p_drink_style_note: "Nota",
      p_bartender_tip: null,
      p_presentation_tip: null,
    });
  });

  it("reports a missing translation row explicitly", async () => {
    const { client } = clientReturning({ code: "P0002", message: "no row" });
    expect(await setRecipeTranslationNotes(client, "recipe", "pt", notes)).toEqual({
      data: null,
      error: { reason: "no_translation_row" },
    });
  });

  it("rejects a too long note without calling the database", async () => {
    const { client, rpc } = clientReturning(null);
    const tooLong = { ...notes, bartender_tip: "x".repeat(241) };
    expect(await setRecipeTranslationNotes(client, "recipe", "pt", tooLong)).toEqual({
      data: null,
      error: { reason: "too_long" },
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("isChangedUpstream (spec 0056 AC-7)", () => {
  const locked = "2026-11-14T00:00:00Z";

  it("flags a locked recipe whose latest source version differs", () => {
    expect(
      isChangedUpstream({
        admin_locked_at: locked,
        source_hash: "v1:a",
        latest_source_hash: "v1:b",
      }),
    ).toBe(true);
  });

  it.each([
    [
      "matching hashes",
      { admin_locked_at: locked, source_hash: "v1:a", latest_source_hash: "v1:a" },
    ],
    [
      "an unlocked recipe",
      { admin_locked_at: null, source_hash: "v1:a", latest_source_hash: "v1:b" },
    ],
    ["no baseline yet", { admin_locked_at: locked, source_hash: null, latest_source_hash: "v1:b" }],
  ])("does not flag %s", (_label, row) => {
    expect(isChangedUpstream(row)).toBe(false);
  });
});

describe("canOpenAdminRecipe (spec 0056 AC-7)", () => {
  const deleted = "2026-11-14T00:00:00Z";

  it("opens every live recipe", () => {
    expect(canOpenAdminRecipe({ deleted_at: null, admin_locked_at: null, source: "admin" })).toBe(
      true,
    );
  });

  it("opens a deleted recipe only when it is a locked catalog recipe", () => {
    expect(
      canOpenAdminRecipe({ deleted_at: deleted, admin_locked_at: deleted, source: "catalog" }),
    ).toBe(true);
    expect(
      canOpenAdminRecipe({ deleted_at: deleted, admin_locked_at: null, source: "catalog" }),
    ).toBe(false);
    expect(
      canOpenAdminRecipe({ deleted_at: deleted, admin_locked_at: deleted, source: "admin" }),
    ).toBe(false);
  });
});

describe("parseFameScore (spec 0056 AC-10)", () => {
  it("reads blank as null and whole numbers 0 to 100 as themselves", () => {
    expect(parseFameScore("")).toEqual({ data: null, error: null });
    expect(parseFameScore("   ")).toEqual({ data: null, error: null });
    expect(parseFameScore("0")).toEqual({ data: 0, error: null });
    expect(parseFameScore(" 72 ")).toEqual({ data: 72, error: null });
    expect(parseFameScore("100")).toEqual({ data: 100, error: null });
  });

  it.each(["101", "-1", "50.5", "50,5", "1e2", "abc", "+5", "1000"])("rejects %s", (text) => {
    expect(parseFameScore(text)).toEqual({ data: null, error: "invalid" });
  });
});

describe("saveAdminRecipe fame score (spec 0056 AC-10)", () => {
  function clientWithRpc() {
    const rpc = vi.fn((name: string) =>
      Promise.resolve(
        name === "admin_upsert_recipe"
          ? { data: "recipe-id", error: null }
          : { data: null, error: null },
      ),
    );
    return { rpc, client: { rpc } as unknown as SupabaseClient<Database> };
  }

  it("always sends p_set_fame_score, with the score or null for blank", async () => {
    const scored = clientWithRpc();
    await saveAdminRecipe(scored.client, { ...formValues, fameScore: "88" });
    expect(scored.rpc).toHaveBeenCalledWith(
      "admin_upsert_recipe",
      expect.objectContaining({ p_set_fame_score: true, p_fame_score: 88 }),
    );

    const blank = clientWithRpc();
    await saveAdminRecipe(blank.client, { ...formValues, fameScore: "" });
    expect(blank.rpc).toHaveBeenCalledWith(
      "admin_upsert_recipe",
      expect.objectContaining({ p_set_fame_score: true, p_fame_score: null }),
    );
  });

  it("saves nothing and reports a form error for an invalid score", async () => {
    const { rpc, client } = clientWithRpc();
    const result = await saveAdminRecipe(client, { ...formValues, fameScore: "150" });
    expect(result).toEqual({
      data: null,
      error: { reason: "validation", errors: [{ field: "fameScore", reason: "invalid" }] },
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("extra tools (spec 0094 AC-4)", () => {
  function upsertArgs(rpc: ReturnType<typeof vi.fn>) {
    const call = (rpc.mock.calls as unknown[][]).find(([name]) => name === "admin_upsert_recipe");
    return call?.[1] as Record<string, unknown>;
  }

  function client() {
    const rpc = vi.fn((name: string) =>
      Promise.resolve(
        name === "admin_upsert_recipe" ? { data: "id", error: null } : { data: null, error: null },
      ),
    );
    return { rpc, client: { rpc } as unknown as SupabaseClient<Database> };
  }

  it("orders and dedupes in the fixed order strainer, muddler", () => {
    expect(orderExtraTools(["muddler", "strainer", "muddler"])).toEqual(["strainer", "muddler"]);
    expect(orderExtraTools(["spoon", "muddler"])).toEqual(["muddler"]);
    expect(orderExtraTools([])).toEqual([]);
  });

  it("keeps a stored null as not classified", () => {
    expect(toExtraTools(null)).toBeNull();
    expect(toExtraTools([])).toEqual([]);
    expect(toExtraTools(["muddler", "strainer"])).toEqual(["strainer", "muddler"]);
  });

  it("sets the extra tools unless both boxes match a loaded value", () => {
    expect(shouldSetExtraTools([], null)).toBe(true);
    expect(shouldSetExtraTools(["strainer"], null)).toBe(true);
    expect(shouldSetExtraTools(["strainer"], ["strainer"])).toBe(false);
    expect(shouldSetExtraTools([], [])).toBe(false);
    expect(shouldSetExtraTools(["strainer", "muddler"], ["strainer"])).toBe(true);
    expect(shouldSetExtraTools([], ["muddler"])).toBe(true);
  });

  it("sends the ticked tools in order with p_set_extra_tools", async () => {
    const { rpc, client: c } = client();
    await saveAdminRecipe(c, { ...formValues, extraTools: ["muddler", "strainer"] });
    expect(upsertArgs(rpc)).toMatchObject({
      p_set_extra_tools: true,
      p_extra_tools: ["strainer", "muddler"],
    });
  });

  it("sends unticked boxes as [] on create, and p_set_extra_tools = false when unchanged", async () => {
    const created = client();
    await saveAdminRecipe(created.client, formValues);
    expect(upsertArgs(created.rpc)).toMatchObject({ p_set_extra_tools: true, p_extra_tools: [] });

    const edited = client();
    await saveAdminRecipe(edited.client, {
      ...formValues,
      recipeId: "r1",
      extraTools: ["strainer"],
      setExtraTools: false,
    });
    expect(upsertArgs(edited.rpc)).toMatchObject({ p_set_extra_tools: false });
  });

  describe("fetchAdminRecipeDetail loads extra_tools for the form", () => {
    function detailClient(extraTools: string[] | null) {
      const row = {
        id: "r1",
        name: "Mojito",
        instructions: "Muddle the mint.",
        image_url: null,
        glass: null,
        alcoholic_status: "alcoholic",
        region: null,
        source: "catalog",
        method: "build",
        method_source: "classifier",
        extra_tools: extraTools,
        fame_score: null,
        admin_locked_at: null,
        source_hash: null,
        latest_source_hash: null,
        deleted_at: null,
        drink_style: null,
        drink_style_note: null,
        bartender_tip: null,
        presentation_tip: null,
        recipe_ingredients: [],
        recipe_tags: [],
        recipe_translations: [],
        recipe_food_pairings: [],
      };
      const select = vi.fn(() => ({
        eq: () => ({ maybeSingle: () => Promise.resolve({ data: row, error: null }) }),
      }));
      return {
        select,
        client: { from: () => ({ select }) } as unknown as SupabaseClient<Database>,
      };
    }

    it("covers AC-4: selects extra_tools so the form has the loaded value", async () => {
      const { select, client: c } = detailClient(["muddler"]);

      await fetchAdminRecipeDetail(c, "r1");

      expect((select.mock.calls[0] as unknown as [string])[0]).toMatch(/\bextra_tools\b/);
    });

    it("covers AC-4: keeps a stored null as null (not classified), so a save always sends it", async () => {
      const { client: c } = detailClient(null);

      const detail = await fetchAdminRecipeDetail(c, "r1");

      expect(detail?.extraTools).toBeNull();
    });

    it("covers AC-4: keeps {} as a real pick, and returns stored tools in the order strainer, muddler", async () => {
      expect((await fetchAdminRecipeDetail(detailClient([]).client, "r1"))?.extraTools).toEqual([]);
      expect(
        (await fetchAdminRecipeDetail(detailClient(["muddler", "strainer"]).client, "r1"))
          ?.extraTools,
      ).toEqual(["strainer", "muddler"]);
    });
  });

  it("rejects an unknown tool before the round trip", async () => {
    const { rpc, client: c } = client();
    const values = {
      ...formValues,
      extraTools: ["spoon"] as unknown as AdminRecipeFormValues["extraTools"],
    };
    expect(validateAdminRecipeForm(values)).toEqual([{ field: "extraTools", reason: "invalid" }]);
    expect((await saveAdminRecipe(c, values)).error?.reason).toBe("validation");
    expect(rpc).not.toHaveBeenCalled();
  });
});
