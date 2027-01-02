import { describe, expect, it } from "vitest";
import {
  resolveGuidedRecipeLoad,
  resolveGuidedSubmissionLoad,
  type GuidedQueryRead,
  type GuidedRecipeLoadInput,
} from "./guidedLoad";
import { parseGuidedParams } from "./guidedMode";
import type { NaSwap, RecipeDetail, RecipeIngredientDetail } from "./recipes";
import type { RecipeVersionDetail } from "./recipeVersions";
import type { MyRecipeSubmission } from "./submissions";

const ok = <T>(data: T): GuidedQueryRead<T> => ({ status: "success", data });
const pending: GuidedQueryRead<never> = { status: "pending", data: undefined };
const failed: GuidedQueryRead<never> = { status: "error", data: undefined };

function swap(id: string): NaSwap {
  return {
    substituteIngredientId: id,
    name: `NA ${id}`,
    ratio: 1,
    note: null,
    category: "other",
    allergens: [],
  };
}

function ingredient(sortOrder: number, naSwaps: readonly NaSwap[] = []): RecipeIngredientDetail {
  return {
    ingredientId: `i${sortOrder}`,
    name: `Ingredient ${sortOrder}`,
    measure: "1 oz",
    sortOrder,
    amountValue: 1,
    amountMaxValue: null,
    amountUnit: "oz",
    category: "spirit",
    isStaple: false,
    allergens: [],
    swapsReviewed: false,
    swaps: [],
    naSwaps: [...naSwaps],
    abv: null,
    volumeRole: null,
    noMeasureReviewed: false,
  };
}

const negroni = {
  id: "r1",
  name: "Negroni",
  instructions: "Stir with ice.\nStrain into a rocks glass.",
  method: "stir",
  straining: "Strain",
  glass: "Rocks",
  mocktailSafe: false,
  ingredients: [ingredient(0, [swap("na-gin")]), ingredient(1)],
} as unknown as RecipeDetail;

const virginMojito = { ...negroni, id: "r2", name: "Nojito", mocktailSafe: true } as RecipeDetail;

const myVersion = {
  id: "v1",
  name: "My Negroni",
  instructions: "Stir it long.\nStrain it over a big cube.",
  recipeId: "r1",
  originalVisible: true,
  lines: [{ ...ingredient(3), storedName: "Gin", ingredientId: null }],
} as unknown as RecipeVersionDetail;

function input(overrides: Partial<GuidedRecipeLoadInput> = {}): GuidedRecipeLoadInput {
  return {
    recipeId: "r1",
    params: parseGuidedParams({}),
    locale: "en",
    recipe: ok(negroni),
    version: pending,
    mocktailsOnly: false,
    ...overrides,
  };
}

const withVersion = parseGuidedParams({ version: "11111111-1111-4111-8111-111111111111" });

describe("resolveGuidedRecipeLoad (spec 0103 AC-14, AC-15)", () => {
  it("opens a catalog recipe that logs itself", () => {
    const state = resolveGuidedRecipeLoad(input());
    expect(state).toMatchObject({ status: "ready", name: "Negroni", logRecipeId: "r1" });
    expect(state.status === "ready" && state.source.versionId).toBe(null);
  });

  it("shows not found for a slug with no id, or a recipe that isn't visible", () => {
    expect(resolveGuidedRecipeLoad(input({ recipeId: null })).status).toBe("not_found");
    expect(resolveGuidedRecipeLoad(input({ recipe: ok(null) })).status).toBe("not_found");
  });

  it("shows loading, then an error that names the failed read", () => {
    expect(resolveGuidedRecipeLoad(input({ recipe: pending })).status).toBe("loading");
    expect(resolveGuidedRecipeLoad(input({ recipe: failed }))).toEqual({
      status: "error",
      failed: "recipe",
    });
  });

  it("keeps a recipe it holds when a refetch fails (spec 0114 AC-3)", () => {
    const heldAfterFailure = { status: "error", data: virginMojito } as const;
    expect(resolveGuidedRecipeLoad(input({ recipe: heldAfterFailure })).status).toBe("ready");
  });

  it("refuses an alcoholic recipe in mocktails only mode, as the recipe page does", () => {
    expect(resolveGuidedRecipeLoad(input({ mocktailsOnly: true })).status).toBe("unavailable");
    expect(resolveGuidedRecipeLoad(input({ mocktailsOnly: "unknown" })).status).toBe("loading");
    expect(
      resolveGuidedRecipeLoad(input({ recipe: ok(virginMojito), mocktailsOnly: true })).status,
    ).toBe("ready");
  });

  it("opens your own version with its original's details and logs the original", () => {
    const state = resolveGuidedRecipeLoad(input({ params: withVersion, version: ok(myVersion) }));
    expect(state).toMatchObject({
      status: "ready",
      name: "My Negroni",
      logRecipeId: "r1",
      mocktail: null,
    });
    expect(state.status === "ready" && state.source).toMatchObject({
      versionId: "v1",
      method: "stir",
      glass: "Rocks",
    });
  });

  it("ignores another user's or a hidden version (it reads as null) and shows the original", () => {
    const state = resolveGuidedRecipeLoad(input({ params: withVersion, version: ok(null) }));
    expect(state).toMatchObject({ status: "ready", name: "Negroni", logRecipeId: "r1" });
    expect(state.status === "ready" && state.source.versionId).toBe(null);
  });

  it("still refuses the original in mocktails only mode when the version is ignored", () => {
    const state = resolveGuidedRecipeLoad(
      input({ params: withVersion, version: ok(null), mocktailsOnly: true }),
    );
    expect(state.status).toBe("unavailable");
  });

  it("opens a version with no Glass row or timer when its original's read fails", () => {
    const state = resolveGuidedRecipeLoad(
      input({ params: withVersion, version: ok(myVersion), recipe: failed }),
    );
    expect(state).toMatchObject({ status: "ready", recipe: null });
    expect(state.status === "ready" && state.source).toMatchObject({ method: null, glass: null });
  });

  it("waits for the original before opening a version", () => {
    expect(
      resolveGuidedRecipeLoad(
        input({ params: withVersion, version: ok(myVersion), recipe: pending }),
      ).status,
    ).toBe("loading");
    expect(resolveGuidedRecipeLoad(input({ params: withVersion, version: pending })).status).toBe(
      "loading",
    );
    expect(resolveGuidedRecipeLoad(input({ params: withVersion, version: failed }))).toEqual({
      status: "error",
      failed: "version",
    });
  });

  it("hides Log it for a version whose original is gone or hidden", () => {
    const gone = { ...myVersion, recipeId: null, originalVisible: false } as RecipeVersionDetail;
    const hidden = { ...myVersion, originalVisible: false } as RecipeVersionDetail;
    for (const version of [gone, hidden]) {
      const state = resolveGuidedRecipeLoad(input({ params: withVersion, version: ok(version) }));
      expect(state).toMatchObject({ status: "ready", logRecipeId: null });
    }
  });

  it("builds the mocktail from the carried picks, and ignores it on a recipe with no swaps", () => {
    const params = parseGuidedParams({ mocktail: "1", picks: "ing%3A0:na-gin" });
    const state = resolveGuidedRecipeLoad(input({ params }));
    expect(state.status === "ready" && state.mocktail).not.toBe(null);
    expect(state).toMatchObject({ logRecipeId: "r1" });

    const noSwaps = { ...negroni, ingredients: [ingredient(0)] } as RecipeDetail;
    const plain = resolveGuidedRecipeLoad(input({ params, recipe: ok(noSwaps) }));
    expect(plain).toMatchObject({ status: "ready", mocktail: null, picks: {} });
  });
});

const mySubmission = {
  id: "s1",
  name: "House sour",
  instructions: "Shake hard.\nStrain into a coupe.",
  locale: "en",
  glass: "Coupe",
  ingredients: [{ name: "Bourbon", measure: "2 oz" }],
} as unknown as MyRecipeSubmission;

describe("resolveGuidedSubmissionLoad (spec 0103 AC-2, AC-15)", () => {
  it("opens your own submission with no Log it and no mocktail", () => {
    const state = resolveGuidedSubmissionLoad({
      sessionLoading: false,
      isLinked: true,
      submission: ok(mySubmission),
    });
    expect(state).toMatchObject({
      status: "ready",
      name: "House sour",
      logRecipeId: null,
      mocktail: null,
      recipe: null,
    });
    expect(state.status === "ready" && state.source).toMatchObject({
      kind: "submission",
      method: null,
    });
  });

  it("shows not found to a guest, and for another user's or a removed id", () => {
    expect(
      resolveGuidedSubmissionLoad({ sessionLoading: false, isLinked: false, submission: pending })
        .status,
    ).toBe("not_found");
    expect(
      resolveGuidedSubmissionLoad({ sessionLoading: false, isLinked: true, submission: ok(null) })
        .status,
    ).toBe("not_found");
  });

  it("waits for the session and the read, and names a failed read", () => {
    expect(
      resolveGuidedSubmissionLoad({ sessionLoading: true, isLinked: false, submission: pending })
        .status,
    ).toBe("loading");
    expect(
      resolveGuidedSubmissionLoad({ sessionLoading: false, isLinked: true, submission: pending })
        .status,
    ).toBe("loading");
    expect(
      resolveGuidedSubmissionLoad({ sessionLoading: false, isLinked: true, submission: failed }),
    ).toEqual({ status: "error", failed: "submission" });
  });
});
