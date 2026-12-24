import { describe, expect, it } from "vitest";
import {
  allowedMethods as sharedAllowedMethods,
  GEAR_TOOLS as SHARED_GEAR_TOOLS,
  GLASS_FAMILIES as SHARED_GLASS_FAMILIES,
} from "../../../packages/shared/src/gear";
import {
  allowedMethods,
  checkGarnish,
  checkIdea,
  GEAR_TOOLS,
  GLASS_FAMILIES,
  ideaGearFromRow,
  ideaPromptGearRule,
  ideaPromptMocktailsRule,
  ideaPromptOpening,
  missingExtraTools,
  nameEntryOutsideRecipe,
  parseMocktailsOnly,
  stapleNamesOutsidePantry,
  toolMismatchHint,
  usesOnlyAvailableIngredients,
  visibleIngredientNames,
  type GearTool,
  type IdeaIngredient,
  type RawDrinkIdea,
} from "./idea-checks";

const pantry = ["Vodka", "Lime Juice", "Simple Syrup"] as const;
const staples = ["Ice", "Water"] as const;

const ingredient = (source_name: string): IdeaIngredient => ({
  name: source_name.toLowerCase(),
  source_name,
  amount: "30 ml",
});

const idea = (overrides: Partial<RawDrinkIdea> = {}): RawDrinkIdea => ({
  ingredients: [ingredient("Vodka"), ingredient("Lime Juice"), ingredient("Simple Syrup")],
  name_source_names: ["Vodka", "Lime Juice"],
  name: "Lime Vodka Sour",
  garnish: { name: "lime wheel", source_name: "Lime" },
  needs_strainer: false,
  needs_muddler: false,
  steps: ["Shake with ice.", "Strain into a chilled glass."],
  ...overrides,
});

describe("checkIdea", () => {
  it("passes an honest idea, labels the outside garnish, and strips name_source_names", () => {
    const result = checkIdea(idea(), pantry, staples);
    expect(result).toEqual({
      ok: true,
      idea: {
        name: "Lime Vodka Sour",
        ingredients: idea().ingredients,
        garnish: { name: "lime wheel", source_name: "Lime", in_pantry: false },
        steps: idea().steps,
      },
    });
    expect(result.ok && "name_source_names" in result.idea).toBe(false);
  });

  it("rejects a name that mentions a mixer the recipe does not use", () => {
    const result = checkIdea(
      idea({ name: "Lime Vodka Soda", name_source_names: ["Vodka", "Soda Water"] }),
      pantry,
      staples,
    );
    expect(result).toEqual({ ok: false, reason: "name_mismatch", offending: "Soda Water" });
  });

  it("passes a mood name with an empty name_source_names", () => {
    const result = checkIdea(
      idea({ name: "Midnight Smash", name_source_names: [] }),
      pantry,
      staples,
    );
    expect(result.ok).toBe(true);
  });

  it("ignores blank name_source_names entries", () => {
    const result = checkIdea(idea({ name_source_names: ["", "   ", "Vodka"] }), pantry, staples);
    expect(result.ok).toBe(true);
  });

  it("does not count the garnish as a recipe ingredient for the name", () => {
    const result = checkIdea(idea({ name_source_names: ["Lime"] }), pantry, staples);
    expect(result).toEqual({ ok: false, reason: "name_mismatch", offending: "Lime" });
  });

  it("reports pantry_mismatch when an attempt fails both checks", () => {
    const result = checkIdea(
      idea({
        ingredients: [ingredient("Vodka"), ingredient("Tonic Water")],
        name_source_names: ["Soda Water"],
      }),
      pantry,
      staples,
    );
    expect(result).toEqual({ ok: false, reason: "pantry_mismatch" });
  });

  it("turns a blank garnish into null instead of failing", () => {
    const result = checkIdea(idea({ garnish: { name: " ", source_name: "" } }), pantry, staples);
    expect(result.ok && result.idea.garnish).toBeNull();
  });
});

describe("nameEntryOutsideRecipe", () => {
  const recipe = [ingredient("Vodka"), ingredient("Lime Juice")];

  it("matches across case and spacing differences", () => {
    expect(nameEntryOutsideRecipe(["  vodka ", "LIME   juice"], recipe)).toBeNull();
  });

  it("allows duplicate entries", () => {
    expect(nameEntryOutsideRecipe(["Vodka", "Vodka"], recipe)).toBeNull();
  });

  it("returns the first offending entry, trimmed", () => {
    expect(nameEntryOutsideRecipe(["Vodka", " Tonic Water ", "Soda Water"], recipe)).toBe(
      "Tonic Water",
    );
  });
});

describe("checkGarnish", () => {
  it("marks a staple garnish as in the pantry", () => {
    expect(checkGarnish({ name: "ice sphere", source_name: "Ice" }, pantry, staples)).toEqual({
      name: "ice sphere",
      source_name: "Ice",
      in_pantry: true,
    });
  });

  it("marks a pantry garnish as in the pantry, across case and spacing", () => {
    expect(
      checkGarnish({ name: "a drop", source_name: " simple  SYRUP " }, pantry, staples)?.in_pantry,
    ).toBe(true);
  });

  it("marks an outside garnish as not in the pantry", () => {
    expect(
      checkGarnish({ name: "mint sprig", source_name: "Mint" }, pantry, staples)?.in_pantry,
    ).toBe(false);
  });

  it("folds a trailing plural s on the garnish side", () => {
    expect(
      checkGarnish({ name: "lime wheels", source_name: "Limes" }, ["Lime"], [])?.in_pantry,
    ).toBe(true);
  });

  it("folds a trailing plural s on the pantry side", () => {
    expect(checkGarnish({ name: "olive", source_name: "Olive" }, ["Olives"], [])?.in_pantry).toBe(
      true,
    );
  });

  it("folds a trailing plural es", () => {
    expect(
      checkGarnish({ name: "peach slice", source_name: "Peaches" }, ["Peach"], [])?.in_pantry,
    ).toBe(true);
  });

  it("returns null for null, a blank name, or a blank source name", () => {
    expect(checkGarnish(null, pantry, staples)).toBeNull();
    expect(checkGarnish({ name: "", source_name: "Lime" }, pantry, staples)).toBeNull();
    expect(checkGarnish({ name: "lime wheel", source_name: "  " }, pantry, staples)).toBeNull();
  });

  it("trims the garnish it returns", () => {
    expect(checkGarnish({ name: " lime wheel ", source_name: " Lime " }, [], [])).toEqual({
      name: "lime wheel",
      source_name: "Lime",
      in_pantry: false,
    });
  });
});

describe("usesOnlyAvailableIngredients", () => {
  it("accepts pantry and staple ingredients", () => {
    expect(
      usesOnlyAvailableIngredients([ingredient("Vodka"), ingredient("Ice")], pantry, staples),
    ).toBe(true);
  });

  it("rejects an ingredient outside the pantry and staples", () => {
    expect(
      usesOnlyAvailableIngredients(
        [ingredient("Vodka"), ingredient("Soda Water")],
        pantry,
        staples,
      ),
    ).toBe(false);
  });

  it("rejects an idea made of staples only", () => {
    expect(
      usesOnlyAvailableIngredients([ingredient("Ice"), ingredient("Water")], pantry, staples),
    ).toBe(false);
  });
});

describe("stapleNamesOutsidePantry", () => {
  it("drops staples the pantry already lists", () => {
    expect(stapleNamesOutsidePantry(["Ice", "Water"], ["vodka", " ICE "])).toEqual(["Water"]);
  });
});

// Spec 0063 AC-8: mocktails only mode.
describe("parseMocktailsOnly", () => {
  it("is true only for a literal true", () => {
    expect(parseMocktailsOnly({ locale: "en", mocktailsOnly: true })).toBe(true);
    expect(parseMocktailsOnly({ mocktailsOnly: "true" })).toBe(false);
    expect(parseMocktailsOnly({ mocktailsOnly: 1 })).toBe(false);
    expect(parseMocktailsOnly({ locale: "en" })).toBe(false);
    expect(parseMocktailsOnly(null)).toBe(false);
    expect(parseMocktailsOnly("mocktailsOnly")).toBe(false);
  });
});

describe("visibleIngredientNames", () => {
  const rows = [
    { id: "vodka", name: "Vodka" },
    { id: "lime", name: "Lime Juice" },
    { id: "soda", name: "Soda Water" },
  ];

  it("keeps every row for adults", () => {
    expect(visibleIngredientNames(rows, null)).toEqual(["Vodka", "Lime Juice", "Soda Water"]);
  });

  it("keeps only visible ingredients in the mode", () => {
    expect(visibleIngredientNames(rows, new Set(["lime", "soda", "ice"]))).toEqual([
      "Lime Juice",
      "Soda Water",
    ]);
  });

  it("rejects an idea that uses a filtered out spirit", () => {
    const mocktailPantry = visibleIngredientNames(rows, new Set(["lime", "soda"]));
    const result = checkIdea(
      idea({
        ingredients: [ingredient("Vodka"), ingredient("Lime Juice"), ingredient("Soda Water")],
        name_source_names: ["Lime Juice"],
        name: "Lime Fizz",
        garnish: null,
      }),
      mocktailPantry,
      staples,
    );
    expect(result.ok).toBe(false);
  });
});

describe("prompt wording", () => {
  it("asks for a non alcoholic drink only in the mode", () => {
    expect(ideaPromptOpening(true)).toContain("non alcoholic drink");
    expect(ideaPromptMocktailsRule(true)).toContain("Do not use or mention any alcoholic");
  });

  it("keeps the adult wording unchanged", () => {
    expect(ideaPromptOpening(false)).toBe(
      "Invent one original cocktail or mocktail recipe using only these ingredients ",
    );
    expect(ideaPromptMocktailsRule(false)).toBe("");
  });
});

describe("tool rule (spec 0075 AC-10)", () => {
  it("passes a shaken idea for a user who owns a shaker", () => {
    expect(checkIdea(idea({ method: "shake" }), pantry, staples, ["shaker"]).ok).toBe(true);
  });

  it("lets a shaker stand in for a mixing glass", () => {
    expect(checkIdea(idea({ method: "stir" }), pantry, staples, ["shaker"]).ok).toBe(true);
  });

  it("does not let a mixing glass stand in for a shaker", () => {
    expect(checkIdea(idea({ method: "shake" }), pantry, staples, ["mixing_glass"])).toEqual({
      ok: false,
      reason: "tool_mismatch",
    });
  });

  it("rejects a blended idea for a user without a blender", () => {
    expect(checkIdea(idea({ method: "blend" }), pantry, staples, ["shaker"])).toEqual({
      ok: false,
      reason: "tool_mismatch",
    });
  });

  it("allows only build and layer when the user owns no tools", () => {
    expect(checkIdea(idea({ method: "build" }), pantry, staples, []).ok).toBe(true);
    expect(checkIdea(idea({ method: "layer" }), pantry, staples, []).ok).toBe(true);
    expect(checkIdea(idea({ method: "shake" }), pantry, staples, [])).toEqual({
      ok: false,
      reason: "tool_mismatch",
    });
  });

  it("rejects a missing or invalid method once tools are set", () => {
    expect(checkIdea(idea(), pantry, staples, ["shaker"])).toEqual({
      ok: false,
      reason: "tool_mismatch",
    });
    expect(checkIdea(idea({ method: null }), pantry, staples, ["shaker"]).ok).toBe(false);
    expect(checkIdea(idea({ method: "muddle" }), pantry, staples, ["shaker"]).ok).toBe(false);
  });

  it("checks nothing about the method when tools are unset", () => {
    expect(checkIdea(idea({ method: "blend" }), pantry, staples, null).ok).toBe(true);
    expect(checkIdea(idea(), pantry, staples).ok).toBe(true);
  });

  it("keeps the pantry rule first and beats a name slip", () => {
    expect(
      checkIdea(idea({ method: "blend", ingredients: [ingredient("Rum")] }), pantry, staples, []),
    ).toEqual({ ok: false, reason: "pantry_mismatch" });
    expect(
      checkIdea(idea({ method: "blend", name_source_names: ["Soda Water"] }), pantry, staples, []),
    ).toEqual({ ok: false, reason: "tool_mismatch" });
  });

  it("never returns the method to clients", () => {
    const result = checkIdea(idea({ method: "shake" }), pantry, staples, ["shaker"]);
    expect(result.ok && "method" in result.idea).toBe(false);
  });
});

describe("strainer and muddler rule (spec 0094 AC-8)", () => {
  const shaken = (overrides: Partial<RawDrinkIdea> = {}): RawDrinkIdea =>
    idea({ method: "shake", ...overrides });

  it("passes an idea that needs a strainer and muddler the user owns", () => {
    expect(
      checkIdea(shaken({ needs_strainer: true, needs_muddler: true }), pantry, staples, [
        "shaker",
        "strainer",
        "muddler",
      ]).ok,
    ).toBe(true);
  });

  it("passes an idea that needs neither, with neither owned", () => {
    expect(checkIdea(shaken(), pantry, staples, ["shaker"]).ok).toBe(true);
  });

  it("rejects an idea that needs a strainer or a muddler the user lacks", () => {
    expect(checkIdea(shaken({ needs_strainer: true }), pantry, staples, ["shaker"])).toEqual({
      ok: false,
      reason: "tool_mismatch",
    });
    expect(
      checkIdea(shaken({ needs_muddler: true }), pantry, staples, ["shaker", "strainer"]),
    ).toEqual({ ok: false, reason: "tool_mismatch" });
  });

  it("lets nothing stand in for a strainer or a muddler", () => {
    expect(
      checkIdea(shaken({ needs_strainer: true }), pantry, staples, [
        "shaker",
        "mixing_glass",
        "blender",
        "muddler",
      ]).ok,
    ).toBe(false);
  });

  it("rejects a missing or non boolean need once tools are set", () => {
    expect(checkIdea(shaken({ needs_strainer: undefined }), pantry, staples, ["shaker"]).ok).toBe(
      false,
    );
    expect(checkIdea(shaken({ needs_muddler: null }), pantry, staples, ["shaker"]).ok).toBe(false);
  });

  it("checks nothing about either tool when tools are unset", () => {
    expect(
      checkIdea(shaken({ needs_strainer: true, needs_muddler: undefined }), pantry, staples, null)
        .ok,
    ).toBe(true);
  });

  it("keeps the pantry rule first and beats a name slip", () => {
    expect(
      checkIdea(
        shaken({ needs_muddler: true, ingredients: [ingredient("Rum")] }),
        pantry,
        staples,
        ["shaker"],
      ),
    ).toEqual({ ok: false, reason: "pantry_mismatch" });
    expect(
      checkIdea(
        shaken({ needs_muddler: true, name_source_names: ["Soda Water"] }),
        pantry,
        staples,
        ["shaker"],
      ),
    ).toEqual({ ok: false, reason: "tool_mismatch" });
  });

  it("never returns either need to clients", () => {
    const result = checkIdea(shaken({ needs_strainer: true }), pantry, staples, [
      "shaker",
      "strainer",
    ]);
    expect(result.ok && "needs_strainer" in result.idea).toBe(false);
    expect(result.ok && "needs_muddler" in result.idea).toBe(false);
  });
});

describe("missingExtraTools", () => {
  it("lists the strainer and muddler the user lacks, in order, and none when unset", () => {
    expect(missingExtraTools(null)).toEqual([]);
    expect(missingExtraTools([])).toEqual(["strainer", "muddler"]);
    expect(missingExtraTools(["shaker", "muddler"])).toEqual(["strainer"]);
    expect(missingExtraTools(["strainer", "muddler"])).toEqual([]);
  });
});

describe("allowedMethods", () => {
  it("matches the shared rule for every tool combination", () => {
    const combos: readonly (readonly GearTool[] | null)[] = [
      null,
      [],
      ["shaker"],
      ["mixing_glass"],
      ["blender"],
      ["shaker", "blender"],
      ["mixing_glass", "blender"],
      ["shaker", "mixing_glass", "blender"],
      ["strainer"],
      ["muddler", "blender"],
      ["shaker", "mixing_glass", "blender", "strainer", "muddler"],
    ];
    combos.forEach((tools) => {
      expect([...allowedMethods(tools)]).toEqual([...sharedAllowedMethods(tools)]);
    });
  });

  it("keeps the hand copied key lists in step with packages/shared", () => {
    expect([...GEAR_TOOLS]).toEqual([...SHARED_GEAR_TOOLS]);
    expect([...GLASS_FAMILIES]).toEqual([...SHARED_GLASS_FAMILIES]);
  });
});

describe("ideaGearFromRow", () => {
  it("reads no row as unset", () => {
    expect(ideaGearFromRow(null)).toEqual({ tools: null, glassFamilies: null });
  });

  it("keeps null groups null, empty groups empty, and drops unknown keys", () => {
    expect(ideaGearFromRow({ tools: [], glass_families: null })).toEqual({
      tools: [],
      glassFamilies: null,
    });
    expect(
      ideaGearFromRow({ tools: ["shaker", "jigger"], glass_families: ["tall", "vase"] }),
    ).toEqual({
      tools: ["shaker"],
      glassFamilies: ["tall"],
    });
  });

  it("keeps stored strainer and muddler ticks (spec 0094 AC-8)", () => {
    expect(ideaGearFromRow({ tools: ["strainer", "muddler"], glass_families: null }).tools).toEqual(
      ["strainer", "muddler"],
    );
  });
});

describe("ideaPromptGearRule", () => {
  it("is empty when both groups are unset, so the prompt is unchanged", () => {
    expect(ideaPromptGearRule({ tools: null, glassFamilies: null })).toBe("");
  });

  it("names the owned tools, the shaker substitute, and the allowed methods", () => {
    const rule = ideaPromptGearRule({ tools: ["shaker"], glassFamilies: null });
    expect(rule).toContain("a shaker");
    expect(rule).toContain("a shaker also works for stirring");
    expect(rule).toContain('Set "method" to one of: shake, stir, build, layer.');
    expect(rule).not.toContain("Serve the drink in one of the user's glasses");
  });

  it("says which of the strainer and muddler the user lacks (spec 0094 AC-8)", () => {
    const both = ideaPromptGearRule({ tools: ["shaker"], glassFamilies: null });
    expect(both).toContain("The user has no strainer and no muddler");
    expect(both).toContain('"needs_strainer" is false');
    expect(both).toContain('"needs_muddler" is false');

    const muddlerOnly = ideaPromptGearRule({ tools: ["shaker", "strainer"], glassFamilies: null });
    expect(muddlerOnly).toContain("a shaker, a strainer");
    expect(muddlerOnly).toContain("The user has no muddler");
    expect(muddlerOnly).not.toContain("needs_strainer");

    const all = ideaPromptGearRule({
      tools: ["shaker", "mixing_glass", "blender", "strainer", "muddler"],
      glassFamilies: null,
    });
    expect(all).toContain("a strainer, a muddler");
    expect(all).not.toContain("has no");
  });

  it("says the user owns no tools and allows only build and layer", () => {
    const rule = ideaPromptGearRule({ tools: [], glassFamilies: null });
    expect(rule).toContain("owns no bar tools");
    expect(rule).toContain('Set "method" to one of: build, layer.');
  });

  it("adds a glass hint only for owned families, with tools left out when unset", () => {
    const rule = ideaPromptGearRule({ tools: null, glassFamilies: ["tall", "short"] });
    expect(rule).toContain("Serve the drink in one of the user's glasses");
    expect(rule).toContain("a tall glass");
    expect(rule).not.toContain("method");
    expect(ideaPromptGearRule({ tools: null, glassFamilies: [] })).toBe("");
  });
});

describe("toolMismatchHint", () => {
  it("names the allowed methods, and is empty with tools unset", () => {
    expect(toolMismatchHint(["blender"])).toContain('Set "method" to one of: build, blend, layer.');
    expect(toolMismatchHint(null)).toBe("");
  });

  it("names the tools the user lacks (spec 0094 AC-8)", () => {
    const hint = toolMismatchHint(["shaker", "strainer"]);
    expect(hint).toContain("a method or a tool the user does not have");
    expect(hint).toContain("The user has no muddler");
    expect(hint).not.toContain("no strainer");
    expect(toolMismatchHint(["shaker", "strainer", "muddler"])).not.toContain("has no");
  });
});
