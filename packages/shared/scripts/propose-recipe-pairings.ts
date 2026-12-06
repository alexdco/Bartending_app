// Propose step for spec 0085 (food pairing suggestions), AC-7, build task 4.
// Sends Claude Haiku (offline, never live) each live recipe's name, raw
// drink_style (unknown when null), mapped taste axes, and ingredients with
// measures, together with the full food list read from the database. For each
// recipe Haiku returns 2 or 3 distinct food ids from the list, ranked best
// first, each with a short reason, or no foods and a short none_reason.
// Writes tagging/recipe-pairings-proposals.json and never the database;
// apply-recipe-pairings applies the reviewed file.
//
// By default covers only live recipes whose pairings_reviewed_at is null.
//
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... ANTHROPIC_API_KEY=... pnpm propose-recipe-pairings
//   --all      every live recipe; each entry carries its current pairings, and
//              applying replaces them, admin edits included
//   --force    replace an existing proposals file
//   --limit <n>  only the first n picked recipes (a trial run before the full one)
import { createClient } from "@supabase/supabase-js";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import type { Database } from "../src/database.types";
import { validateRecipePairingProposals, type RecipePairingProposal } from "../src/foodPairingSeed";
import { FOOD_GROUPS, type FoodGroup } from "../src/foodPairings";
import {
  assertSameIds,
  chunk,
  fetchAllRows,
  MAX_RETRIES,
  parseLimitFlag,
  refuseToOverwrite,
  requireEnv,
  reviewFilePath,
  withRetry,
  writeReviewFile,
} from "./review-file";

// The same Haiku model the glossary draft and food list scripts use.
const MODEL = "claude-haiku-5-5";
const BATCH_SIZE = 10;
const PROPOSALS_FILE_PATH = reviewFilePath("recipe-pairings-proposals.json");

interface FoodOption {
  readonly id: string;
  readonly name: string;
  readonly foodGroup: FoodGroup;
}

interface RecipeInput {
  readonly id: string;
  readonly name: string;
  readonly drinkStyle: string;
  readonly axes: readonly string[];
  readonly ingredients: readonly string[];
  readonly current: readonly string[];
}

const responseSchema = (foodIds: readonly [string, ...string[]]) =>
  z.object({
    recipes: z.array(
      z.object({
        id: z.string(),
        pairings: z.array(
          z.object({
            food_id: z.enum(foodIds),
            reason: z.string().describe("One short sentence on why it fits this drink"),
          }),
        ),
        none_reason: z
          .string()
          .nullable()
          .describe("Only when pairings is empty: one short sentence on why nothing fits"),
      }),
    ),
  });

const systemPrompt = (foods: readonly FoodOption[]): string =>
  [
    "You suggest food for a cocktail app's 'Pairs well with' line on each recipe page.",
    "Pick only from this food list (id: name), grouped by food group:",
    ...FOOD_GROUPS.flatMap((group) => [
      `${group}:`,
      ...foods.filter((f) => f.foodGroup === group).map((f) => `  ${f.id}: ${f.name}`),
    ]),
    "",
    "For each drink, either:",
    "- pick 2 or 3 different foods from the list, ranked best match first, each with a short",
    "  reason (one sentence, plain text, about the flavors that meet), and none_reason null; or",
    "- pick no foods and give a short none_reason.",
    "Rules:",
    "- Match the drink's flavor, weight, and style: bright citrus drinks with seafood and light",
    "  snacks, rich or stirred drinks with cheese, cured meat, or chocolate, creamy or sweet",
    "  drinks with desserts.",
    "- When two foods fit equally well, prefer foods from different groups.",
    "- No foods is better than a weak pick. A shooter, a hot toddy, or a drink you would not",
    "  serve alongside food may get none.",
    "- Use only ids from the list, exactly as written. Return one entry per drink, echoing its",
    "  id exactly.",
  ].join("\n");

const describeRecipe = (recipe: RecipeInput): string =>
  [
    `id: ${recipe.id}`,
    `name: ${recipe.name}`,
    `drink style: ${recipe.drinkStyle}`,
    `taste: ${recipe.axes.length > 0 ? recipe.axes.join(", ") : "unknown"}`,
    `ingredients: ${recipe.ingredients.join("; ")}`,
  ].join("\n");

async function proposeBatch(
  anthropic: Anthropic,
  foods: readonly FoodOption[],
  batch: readonly RecipeInput[],
  withCurrent: boolean,
): Promise<readonly RecipePairingProposal[]> {
  const [first, ...rest] = foods.map((f) => f.id);
  if (first === undefined) throw new Error("the food list is empty");
  const message = await anthropic.messages.parse({
    model: MODEL,
    max_tokens: 4096,
    system: systemPrompt(foods),
    messages: [{ role: "user", content: batch.map(describeRecipe).join("\n---\n") }],
    output_config: { format: zodOutputFormat(responseSchema([first, ...rest])) },
  });
  const parsed = message.parsed_output;
  if (!parsed) {
    throw new Error(`no parseable response (stop_reason: ${message.stop_reason})`);
  }

  assertSameIds(
    batch.map((r) => r.id),
    parsed.recipes.map((r) => r.id),
  );

  const foodNames = new Map(foods.map((f) => [f.id, f.name]));
  const byId = new Map(batch.map((r) => [r.id, r]));
  // Batch order, name right under the id, picks in rank order.
  const proposals: readonly RecipePairingProposal[] = batch.map((recipe) => {
    const reply = parsed.recipes.find((r) => r.id === recipe.id);
    const pairings = (reply?.pairings ?? []).map((p) => ({
      food_id: p.food_id,
      food_name: foodNames.get(p.food_id) ?? "",
      reason: p.reason.trim(),
    }));
    return {
      id: recipe.id,
      name: byId.get(recipe.id)?.name ?? "",
      ...(withCurrent ? { current: recipe.current } : {}),
      pairings,
      none_reason: pairings.length === 0 ? (reply?.none_reason?.trim() ?? null) : null,
    };
  });

  // The same checks apply runs, plus a reason for every none.
  const validation = validateRecipePairingProposals(proposals, {
    foodIds: new Set(foods.map((f) => f.id)),
    recipeIds: new Set(batch.map((r) => r.id)),
    requireNoneReason: true,
  });
  if (!validation.ok) {
    throw new Error(`invalid picks: ${validation.errors.join("; ")}`);
  }
  return proposals;
}

type IngredientRow = {
  measure: string | null;
  sort_order: number;
  ingredients: { name: string } | null;
};

const ingredientLines = (rows: readonly IngredientRow[] | null): readonly string[] =>
  [...(rows ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((ri) => [ri.measure?.trim(), ri.ingredients?.name].filter(Boolean).join(" "))
    .filter((line) => line.length > 0);

async function main() {
  const all = process.argv.includes("--all");
  const limit = parseLimitFlag();
  refuseToOverwrite(PROPOSALS_FILE_PATH, process.argv.includes("--force"));

  const env = requireEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY"]);
  const supabase = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

  if (all) {
    console.warn(
      "--all: applying this file will replace every listed recipe's pairings, " +
        "including ones an admin set. Each entry shows its current pairings.",
    );
  }

  const foodRows = await fetchAllRows("pairing foods", (from, to) =>
    supabase
      .from("pairing_foods")
      .select("id, name, food_group, sort_order")
      .order("id")
      .range(from, to),
  );
  const foods: readonly FoodOption[] = foodRows
    .flatMap((f) =>
      (FOOD_GROUPS as readonly string[]).includes(f.food_group)
        ? [{ ...f, foodGroup: f.food_group as FoodGroup }]
        : [],
    )
    .sort(
      (a, b) =>
        FOOD_GROUPS.indexOf(a.foodGroup) - FOOD_GROUPS.indexOf(b.foodGroup) ||
        a.sort_order - b.sort_order,
    )
    .map(({ id, name, foodGroup }) => ({ id, name, foodGroup }));
  if (foods.length === 0) {
    console.error("The food list is empty. Apply the food pairing seed migration first.");
    process.exit(1);
  }

  const recipes = await fetchAllRows("recipes", (from, to) => {
    const query = supabase
      .from("recipes")
      .select(
        "id, name, drink_style, recipe_ingredients ( measure, sort_order, ingredients ( name ) )",
      )
      .is("deleted_at", null);
    return (all ? query : query.is("pairings_reviewed_at", null))
      .order("name")
      .order("id")
      .range(from, to);
  });
  const picked = limit === undefined ? recipes : recipes.slice(0, limit);
  if (picked.length === 0) {
    console.log("Every live recipe has reviewed pairings; nothing to propose, no file written.");
    return;
  }

  const tasteAxes = await fetchAllRows("taste axes", (from, to) =>
    supabase
      .from("recipe_taste_axes")
      .select("recipe_id, axis")
      .order("recipe_id")
      .order("axis")
      .range(from, to),
  );
  const axesByRecipe = tasteAxes.reduce(
    (acc, row) =>
      row.recipe_id === null || row.axis === null
        ? acc
        : acc.set(row.recipe_id, [...(acc.get(row.recipe_id) ?? []), row.axis]),
    new Map<string, readonly string[]>(),
  );

  const current = all
    ? await fetchAllRows("recipe food pairings", (from, to) =>
        supabase
          .from("recipe_food_pairings")
          .select("recipe_id, position, pairing_foods ( name )")
          .order("recipe_id")
          .order("position")
          .range(from, to),
      )
    : [];
  const currentByRecipe = current.reduce(
    (acc, row) =>
      acc.set(row.recipe_id, [...(acc.get(row.recipe_id) ?? []), row.pairing_foods?.name ?? "?"]),
    new Map<string, readonly string[]>(),
  );

  const inputs: readonly RecipeInput[] = picked.map((r) => ({
    id: r.id,
    name: r.name,
    drinkStyle: r.drink_style ?? "unknown",
    axes: axesByRecipe.get(r.id) ?? [],
    ingredients: ingredientLines(r.recipe_ingredients),
    current: currentByRecipe.get(r.id) ?? [],
  }));

  console.log(
    `Proposing pairings for ${inputs.length} recipes from ${foods.length} foods, ` +
      `in batches of ${BATCH_SIZE}...`,
  );

  let proposals: readonly RecipePairingProposal[] = [];
  let dropped: readonly RecipeInput[] = [];
  for (const batch of chunk(inputs, BATCH_SIZE)) {
    const label = `Batch starting with "${batch[0]?.name}"`;
    const result = await withRetry(label, () => proposeBatch(anthropic, foods, batch, all));
    if (result) {
      proposals = [...proposals, ...result];
      writeReviewFile(PROPOSALS_FILE_PATH, proposals);
      console.log(`Proposed ${proposals.length} of ${inputs.length}.`);
    } else {
      dropped = [...dropped, ...batch];
      console.error(`Dropped ${label} after ${MAX_RETRIES} failed attempts.`);
    }
  }

  const none = proposals.filter((p) => p.pairings.length === 0).length;
  console.log(
    `Done. ${proposals.length} recipes in ${PROPOSALS_FILE_PATH} ` +
      `(${proposals.length - none} with foods, ${none} with none). Review the picks and ` +
      "none reasons, then run apply-recipe-pairings.",
  );
  if (dropped.length > 0) {
    console.warn(
      `Dropped ${dropped.length} recipes. Apply this file, then run again; the next ` +
        "default run picks up only recipes still unreviewed:",
    );
    for (const r of dropped) console.warn(`  - ${r.id} (${r.name})`);
    process.exit(1);
  }
}

main();
