// Propose step for spec 0085 (food pairing suggestions), AC-5, build task 3.
// Sends Claude Haiku (offline, never live) a summary of the live catalog
// (live means recipes.deleted_at is null): distinct recipes per taste axis,
// per drink style (null as unknown), and the 60 non staple ingredients used
// by the most recipes. Haiku drafts 50 to 80 foods a home host can serve,
// across the six food groups, each with a slug id, an English name, and the
// 8 non English names. Writes tagging/pairing-foods-proposals.json with
// "reviewed": false on every food. Never writes to the database;
// apply-pairing-foods turns the reviewed file into the seed migration.
//
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... ANTHROPIC_API_KEY=... pnpm propose-pairing-foods
//   --force    replace an existing proposals file
import { CLAUDE_HAIKU_MODEL } from "../src/claudeModel";
import { createClient } from "@supabase/supabase-js";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import type { Database } from "../src/database.types";
import { FOOD_GROUPS } from "../src/foodPairings";
import {
  PROPOSED_FOOD_COUNT,
  inGroupOrder,
  summarizeCatalogForFoods,
  validateFoodProposals,
  type CatalogSummary,
  type FoodProposal,
} from "../src/foodPairingSeed";
import { LOCALE_AI_LANGUAGE, NON_DEFAULT_LOCALES } from "../src/locale";
import {
  fetchAllRows,
  refuseToOverwrite,
  requireEnv,
  reviewFilePath,
  withRetry,
  writeReviewFile,
} from "./review-file";

// The same Haiku model the glossary draft script uses (spec 0085, script mechanics).
const MODEL = CLAUDE_HAIKU_MODEL;
const PROPOSALS_FILE_PATH = reviewFilePath("pairing-foods-proposals.json");

const ResponseSchema = z.object({
  foods: z.array(
    z.object({
      id: z.string().describe("snake_case slug, a to z, digits, underscores, starts with a letter"),
      name: z.string().describe("Generic English name, sentence case, at most 60 characters"),
      food_group: z.enum(FOOD_GROUPS),
      names: z.object({
        es: z.string(),
        pt: z.string(),
        fr: z.string(),
        ru: z.string(),
        hi: z.string(),
        ja: z.string(),
        ko: z.string(),
        zh: z.string(),
      }),
    }),
  ),
});

const SYSTEM = [
  "You build the shared food list for a cocktail app's 'Pairs well with' line.",
  "Each recipe page will later name two or three foods from this list, so the list must cover",
  "what the catalog's drinks call for.",
  "",
  `Propose between ${PROPOSED_FOOD_COUNT.min} and ${PROPOSED_FOOD_COUNT.max} foods. Rules:`,
  "- Foods a home host can actually serve with drinks: bar snacks, small plates, cheeses,",
  "  cured meats, seafood bites, vegetarian plates, and desserts.",
  "- Generic names, never brands or restaurant dishes nobody makes at home. Sentence case,",
  '  short (for example "Salted nuts", "Grilled shrimp", "Dark chocolate").',
  `- Spread across all six groups: ${FOOD_GROUPS.join(", ")}. Every group gets several foods.`,
  "- Alcohol neutral wording: describe the food only, never the drink or alcohol.",
  "- No two foods so close that a reader could not tell them apart.",
  "- id: a snake_case slug of the English name (a to z, digits, underscores, starts with a",
  "  letter, 2 to 41 characters). Every id and every English name is unique.",
  "- names: the natural name a home cook in each language would use, at most 60 characters:",
  ...NON_DEFAULT_LOCALES.map((locale) => `  ${locale}: ${LOCALE_AI_LANGUAGE[locale]}`),
  "",
  "List the foods grouped by food_group, in the order above, the most useful foods first.",
].join("\n");

const countsLine = (rows: CatalogSummary["axes"]): string =>
  rows.map((row) => `${row.value} ${row.recipes}`).join(", ");

const userMessage = (summary: CatalogSummary): string =>
  [
    `The catalog has ${summary.liveRecipes} drinks.`,
    `Recipes per taste axis: ${countsLine(summary.axes)}.`,
    `Recipes per drink style: ${countsLine(summary.drinkStyles)}.`,
    `Most used ingredients (recipes using each): ${countsLine(summary.topIngredients)}.`,
  ].join("\n");

async function proposeFoods(
  anthropic: Anthropic,
  summary: CatalogSummary,
): Promise<readonly FoodProposal[]> {
  const message = await anthropic.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    messages: [{ role: "user", content: userMessage(summary) }],
    output_config: { format: zodOutputFormat(ResponseSchema) },
  });
  const parsed = message.parsed_output;
  if (!parsed) {
    throw new Error(`no parseable response (stop_reason: ${message.stop_reason})`);
  }
  const { min, max } = PROPOSED_FOOD_COUNT;
  if (parsed.foods.length < min || parsed.foods.length > max) {
    throw new Error(`got ${parsed.foods.length} foods, expected ${min} to ${max}`);
  }
  const foods = inGroupOrder(parsed.foods.map((food) => ({ ...food, reviewed: false })));
  // AC-5: the same checks apply runs, except reviewed.
  const validation = validateFoodProposals(foods, { requireReviewed: false });
  if (!validation.ok) {
    throw new Error(`the list breaks the checks:\n  - ${validation.errors.join("\n  - ")}`);
  }
  return foods;
}

async function main() {
  refuseToOverwrite(PROPOSALS_FILE_PATH, process.argv.includes("--force"));

  const env = requireEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY"]);
  const supabase = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

  const recipes = await fetchAllRows("recipes", (from, to) =>
    supabase
      .from("recipes")
      .select("id, drink_style")
      .is("deleted_at", null)
      .order("id")
      .range(from, to),
  );
  const tasteAxes = await fetchAllRows("taste axes", (from, to) =>
    supabase
      .from("recipe_taste_axes")
      .select("recipe_id, axis")
      .order("recipe_id")
      .order("axis")
      .range(from, to),
  );
  const recipeIngredients = await fetchAllRows("recipe ingredients", (from, to) =>
    supabase
      .from("recipe_ingredients")
      .select("recipe_id, ingredient_id")
      .order("recipe_id")
      .order("ingredient_id")
      .range(from, to),
  );
  const ingredients = await fetchAllRows("ingredients", (from, to) =>
    supabase.from("ingredients").select("id, name, is_staple").order("id").range(from, to),
  );

  const summary = summarizeCatalogForFoods({ recipes, tasteAxes, recipeIngredients, ingredients });
  console.log(
    `Catalog: ${summary.liveRecipes} live recipes, ${summary.axes.length} taste axes, ` +
      `${summary.drinkStyles.length} drink styles, ${summary.topIngredients.length} top ingredients.`,
  );

  const foods = await withRetry("Food list", () => proposeFoods(anthropic, summary));
  if (foods === null) {
    console.error("No usable food list after every retry; nothing written.");
    process.exit(1);
  }

  writeReviewFile(PROPOSALS_FILE_PATH, foods);
  const perGroup = FOOD_GROUPS.map(
    (group) => `${group} ${foods.filter((f) => f.food_group === group).length}`,
  ).join(", ");
  console.log(
    `Wrote ${foods.length} foods (${perGroup}) to ${PROPOSALS_FILE_PATH}.\n` +
      'Review every food and all 8 names, set "reviewed": true on each, then run apply-pairing-foods.',
  );
}

main();
