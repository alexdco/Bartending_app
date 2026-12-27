import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import type { AdminRecipeFormValues } from "../adminRecipes";
import {
  approveRecipeSubmission,
  checkDuplicateRecipeNamesBeforeSubmit,
  DUPLICATE_SUBMIT_CHECK_TIMEOUT_MS,
} from "./api";

const values: AdminRecipeFormValues = {
  recipeId: null,
  name: "Hairy Naval",
  instructions: "Build over ice.",
  glass: "Highball Glass",
  alcoholicStatus: "alcoholic",
  region: null,
  ingredients: [{ name: "Peach Schnapps", measure: "1 oz" }],
  tags: [],
  flavorProfile: null,
  method: "build",
  setMethod: true,
  extraTools: [],
  setExtraTools: false,
  fameScore: "",
  drinkStyle: null,
  drinkStyleNote: "",
  bartenderTip: "",
  presentationTip: "",
  foodPairings: [null, null, null],
  loadedFoodPairings: [],
};

describe("approveRecipeSubmission (spec 0075 AC-1)", () => {
  it("sends the canonical glass name to the approve function", async () => {
    const invoke = vi.fn(() => Promise.resolve({ data: { recipe_id: "r1" }, error: null }));
    const rpc = vi.fn(() => Promise.resolve({ data: null, error: null }));
    const client = { functions: { invoke }, rpc } as unknown as SupabaseClient<Database>;

    const result = await approveRecipeSubmission(client, {
      submissionId: "s1",
      expectedUpdatedAt: "2026-12-01T00:00:00Z",
      keepPhoto: false,
      values,
    });

    expect(result).toEqual({ data: { recipeId: "r1" }, error: null });
    expect(invoke).toHaveBeenCalledWith(
      "admin-approve-submission",
      expect.objectContaining({
        body: expect.objectContaining({
          recipe: expect.objectContaining({ glass: "Highball glass" }),
        }),
      }),
    );
  });
});

describe("approveRecipeSubmission extra tools (spec 0094 AC-4)", () => {
  function approvalClient() {
    const invoke = vi.fn(() => Promise.resolve({ data: { recipe_id: "r1" }, error: null }));
    const rpc = vi.fn(() => Promise.resolve({ data: null, error: null }));
    return {
      invoke,
      client: { functions: { invoke }, rpc } as unknown as SupabaseClient<Database>,
    };
  }

  function sentRecipe(invoke: ReturnType<typeof vi.fn>) {
    const call = invoke.mock.calls[0] as unknown as [
      string,
      { body: { recipe: Record<string, unknown> } },
    ];
    return call[1].body.recipe;
  }

  const approve = (
    client: SupabaseClient<Database>,
    extraTools: AdminRecipeFormValues["extraTools"],
  ) =>
    approveRecipeSubmission(client, {
      submissionId: "s1",
      expectedUpdatedAt: "2026-12-01T00:00:00Z",
      keepPhoto: false,
      values: { ...values, extraTools },
    });

  it("covers AC-4: sends the ticked tools deduplicated in the order strainer, muddler", async () => {
    const { invoke, client } = approvalClient();

    await approve(client, ["muddler", "strainer", "muddler"]);

    expect(sentRecipe(invoke).extra_tools).toEqual(["strainer", "muddler"]);
  });

  it("covers AC-4: sends [] when both boxes are unticked, so no new null arrives", async () => {
    const { invoke, client } = approvalClient();

    await approve(client, []);

    expect(sentRecipe(invoke).extra_tools).toEqual([]);
  });

  it("covers AC-4: sends the tools even when setExtraTools is false, since an approval always sets them", async () => {
    const { invoke, client } = approvalClient();

    await approveRecipeSubmission(client, {
      submissionId: "s1",
      expectedUpdatedAt: "2026-12-01T00:00:00Z",
      keepPhoto: false,
      values: { ...values, extraTools: ["strainer"], setExtraTools: false },
    });

    expect(sentRecipe(invoke).extra_tools).toEqual(["strainer"]);
  });

  it("covers AC-4: rejects an unknown tool before calling the Edge Function", async () => {
    const { invoke, client } = approvalClient();

    const result = await approve(client, [
      "shaker",
    ] as unknown as AdminRecipeFormValues["extraTools"]);

    expect(result.error).toEqual({
      reason: "validation",
      errors: [{ field: "extraTools", reason: "invalid" }],
    });
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe("approveRecipeSubmission flavor profile (spec 0081 AC-20)", () => {
  it("sends name and axis objects as flavor_profile", async () => {
    const invoke = vi.fn(() => Promise.resolve({ data: { recipe_id: "r1" }, error: null }));
    const rpc = vi.fn(() => Promise.resolve({ data: null, error: null }));
    const client = { functions: { invoke }, rpc } as unknown as SupabaseClient<Database>;

    await approveRecipeSubmission(client, {
      submissionId: "s1",
      expectedUpdatedAt: "2026-12-01T00:00:00Z",
      keepPhoto: false,
      values: {
        ...values,
        flavorProfile: [
          { name: " Zingy ", axis: "sour" },
          { name: "Tart", axis: null },
          { name: "tart", axis: "sweet" },
        ],
      },
    });

    expect(invoke).toHaveBeenCalledWith(
      "admin-approve-submission",
      expect.objectContaining({
        body: expect.objectContaining({
          recipe: expect.objectContaining({
            flavor_profile: [
              { name: "Zingy", axis: "sour" },
              { name: "Tart", axis: null },
            ],
          }),
        }),
      }),
    );
  });
});

describe("checkDuplicateRecipeNamesBeforeSubmit", () => {
  const row = {
    id: "r1",
    name: "Negroni",
    image_url: null,
    alcoholic_status: "alcoholic",
    base_name: null,
    missing_tools: null,
    missing_glass_family: null,
    hidden_by_gear: 0,
  };
  const clientWith = (rpc: () => Promise<unknown>) =>
    ({ rpc: vi.fn(rpc) }) as unknown as SupabaseClient<Database>;
  const args = { name: "Negroni", locale: "en" } as const;

  it("returns the matches when the check answers in time", async () => {
    const client = clientWith(() => Promise.resolve({ data: [row], error: null }));

    const matches = await checkDuplicateRecipeNamesBeforeSubmit(client, args);

    expect(matches.map((match) => match.id)).toEqual(["r1"]);
  });

  it("gives up with no matches once the check runs past its deadline, so the save goes ahead", async () => {
    vi.useFakeTimers();
    try {
      const client = clientWith(() => new Promise(() => {}));

      const check = checkDuplicateRecipeNamesBeforeSubmit(client, args);
      await vi.advanceTimersByTimeAsync(DUPLICATE_SUBMIT_CHECK_TIMEOUT_MS);

      await expect(check).resolves.toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("treats a failed check as no matches", async () => {
    const client = clientWith(() => Promise.resolve({ data: null, error: new Error("offline") }));

    await expect(checkDuplicateRecipeNamesBeforeSubmit(client, args)).resolves.toEqual([]);
  });
});

describe("approveRecipeSubmission extra tools (spec 0094 AC-4)", () => {
  it("always sends the ticked tools in order, [] when none", async () => {
    const invoke = vi.fn(() => Promise.resolve({ data: { recipe_id: "r1" }, error: null }));
    const rpc = vi.fn(() => Promise.resolve({ data: null, error: null }));
    const client = { functions: { invoke }, rpc } as unknown as SupabaseClient<Database>;
    const input = {
      submissionId: "s1",
      expectedUpdatedAt: "2026-12-01T00:00:00Z",
      keepPhoto: false,
    };

    await approveRecipeSubmission(client, { ...input, values });
    await approveRecipeSubmission(client, {
      ...input,
      values: { ...values, extraTools: ["muddler", "strainer"] },
    });

    const recipes = (invoke.mock.calls as unknown as [string, { body: { recipe: unknown } }][]).map(
      ([, options]) => options.body.recipe,
    );
    expect(recipes[0]).toMatchObject({ extra_tools: [] });
    expect(recipes[1]).toMatchObject({ extra_tools: ["strainer", "muddler"] });
  });
});
