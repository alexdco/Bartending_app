// Propose step for spec 0078 (drink strength estimate), AC-10.
// Asks Claude Haiku for a typical ABV for each alcoholic ingredient, and a
// volume role (liquid or garnish) for every other categorized ingredient,
// with a one line reason and a needsCheck flag. Writes a review file with
// the needsCheck rows first. Never writes to the database;
// apply-ingredient-strength.ts does that after you review the file.
//
// Usage:
//   ANTHROPIC_API_KEY=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... pnpm propose-ingredient-strength
//   --force   replace an existing review file
import { CLAUDE_HAIKU_MODEL } from "../src/claudeModel";
import { createClient } from "@supabase/supabase-js";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import type { Database } from "../src/database.types";
import {
  isAlcoholicCategory,
  isIngredientCategory,
  type IngredientCategory,
} from "../src/ingredientCategory";
import {
  sortForReview,
  validateIngredientStrengthProposals,
  type IngredientStrengthProposal,
} from "../src/ingredientStrengthProposals";
import { VOLUME_ROLES } from "../src/recipes";
import {
  assertSameIds,
  chunk,
  fetchAllRows,
  MAX_RETRIES,
  refuseToOverwrite,
  requireEnv,
  reviewFilePath,
  withRetry,
  writeReviewFile,
} from "./review-file";

const REVIEW_FILE_PATH = reviewFilePath("ingredient-strength-proposals.json");
const BATCH_SIZE = 25;
/** A batch that fails every attempt is retried in groups this size, so one bad row drops few. */
const FALLBACK_BATCH_SIZE = 5;

const ResponseSchema = z.object({
  ingredients: z.array(
    z.object({
      id: z.string(),
      abv: z
        .number()
        .nullable()
        .describe("Typical ABV percent for alcoholic rows; null for every other row."),
      volumeRole: z
        .enum(VOLUME_ROLES)
        .nullable()
        .describe("liquid or garnish for non alcoholic rows; null for alcoholic rows."),
      reason: z.string().describe("One short line on why."),
      needsCheck: z.boolean(),
    }),
  ),
});

interface IngredientInput {
  readonly id: string;
  readonly name: string;
  readonly category: IngredientCategory;
}

const PROMPT_RULES =
  `You review cocktail ingredients for a drink strength estimate. Each ingredient has a ` +
  `category. Rows marked "alcoholic: yes" (spirit, liqueur, wine_beer) need "abv": the ` +
  `typical alcohol by volume in percent, at most one decimal, for the product as sold ` +
  `(a generic "Rum" gets a typical 40; a named product gets its usual bottling strength; ` +
  `a non alcoholic product filed here gets 0). Every alcoholic row needs a number, never ` +
  `null: bitters, tinctures, and unfamiliar products included. When unsure, give your best ` +
  `typical value and set needsCheck to true. Set "volumeRole" to null on those rows.\n\n` +
  `Rows marked "alcoholic: no" need "volumeRole" and "abv": null. The role rule: an ` +
  `ingredient that may be juiced or poured in any recipe is "liquid" (plain "Lime", ` +
  `"Lemon", "Orange", juices, syrups, sodas, cream, water, egg white). Peels, twists, ` +
  `wedges named as such, sprigs, leaves, cherries, olives, rims (salt, sugar), other ` +
  `solids, and ice are "garnish". When unsure, choose "liquid".\n\n` +
  `"needsCheck" is true for generic names (like "Rum", "Bitters", "Red wine"), for ` +
  `products whose ABV differs by market (like Campari), and for any ingredient that can ` +
  `be both juiced and used as a garnish (like "Lime"); otherwise false.\n\n` +
  `Give a one line reason for every row. Return one entry per ingredient, echoing its id ` +
  `exactly.`;

function toProposal(
  input: IngredientInput,
  item: z.infer<typeof ResponseSchema>["ingredients"][number],
): IngredientStrengthProposal {
  const base = {
    id: input.id,
    name: input.name,
    category: input.category,
    reason: item.reason,
    needsCheck: item.needsCheck,
  };
  if (isAlcoholicCategory(input.category)) {
    if (item.abv === null) throw new Error(`no abv for alcoholic "${input.name}"`);
    return { ...base, abv: Math.round(item.abv * 10) / 10 };
  }
  if (item.volumeRole === null) throw new Error(`no volumeRole for "${input.name}"`);
  return { ...base, volumeRole: item.volumeRole };
}

async function proposeBatch(
  anthropic: Anthropic,
  batch: readonly IngredientInput[],
): Promise<IngredientStrengthProposal[]> {
  const list = batch
    .map(
      (i) =>
        `id: ${i.id}\nname: ${i.name}\ncategory: ${i.category}\n` +
        `alcoholic: ${isAlcoholicCategory(i.category) ? "yes" : "no"}`,
    )
    .join("\n---\n");

  const message = await anthropic.messages.parse({
    model: CLAUDE_HAIKU_MODEL,
    // Haiku 5.5 thinks by default; off keeps 4.5's token use and latency.
    thinking: { type: "disabled" },
    max_tokens: 8192,
    messages: [{ role: "user", content: `${PROMPT_RULES}\n\n${list}` }],
    output_config: { format: zodOutputFormat(ResponseSchema) },
  });

  const parsed = message.parsed_output;
  if (!parsed) {
    throw new Error(`no parseable response (stop_reason: ${message.stop_reason})`);
  }

  assertSameIds(
    batch.map((i) => i.id),
    parsed.ingredients.map((i) => i.id),
  );

  const inputs = new Map(batch.map((i) => [i.id, i]));
  const proposals = parsed.ingredients.map((item) => {
    const input = inputs.get(item.id);
    if (!input) throw new Error(`unknown id ${item.id}`);
    return toProposal(input, item);
  });

  const validation = validateIngredientStrengthProposals(proposals);
  if (!validation.ok) {
    throw new Error(`invalid proposals: ${validation.errors.join("; ")}`);
  }
  return [...validation.proposals];
}

interface GroupOutcome {
  readonly result: readonly IngredientStrengthProposal[] | null;
  readonly size: number;
  readonly first: string;
}

/** Sequential on purpose: keeps the request rate the same as the main loop. */
async function proposeInSmallGroups(
  anthropic: Anthropic,
  batch: readonly IngredientInput[],
): Promise<readonly GroupOutcome[]> {
  const outcomes: GroupOutcome[] = [];
  for (const group of chunk(batch, FALLBACK_BATCH_SIZE)) {
    const first = group[0]?.name ?? "";
    const result = await withRetry(`Group starting with "${first}"`, () =>
      proposeBatch(anthropic, group),
    );
    outcomes.push({ result, size: group.length, first });
  }
  return outcomes;
}

async function main() {
  const force = process.argv.includes("--force");
  refuseToOverwrite(REVIEW_FILE_PATH, force);

  const env = requireEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY"]);
  const supabase = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

  // Every categorized ingredient not reviewed yet (AC-10). Null category
  // rows wait for classification; they can't be told apart yet.
  // Paged: one select stops at the 1,000 row API cap and the catalog is larger.
  const rows = await fetchAllRows("ingredients", (from, to) =>
    supabase
      .from("ingredients")
      .select("id, name, category")
      .not("category", "is", null)
      .is("strength_reviewed_at", null)
      .order("name")
      .order("id")
      .range(from, to),
  );
  const unknown = rows.filter((r) => r.category === null || !isIngredientCategory(r.category));
  if (unknown.length > 0) {
    console.warn(
      `Skipping ${unknown.length} ingredients with an unknown category: ` +
        unknown.map((r) => `${r.name} (${r.category})`).join(", "),
    );
  }
  const inputs: IngredientInput[] = rows.flatMap((r) =>
    r.category !== null && isIngredientCategory(r.category)
      ? [{ id: r.id, name: r.name, category: r.category }]
      : [],
  );

  console.log(
    `Proposing strength data for ${inputs.length} ingredients in batches of ${BATCH_SIZE}...`,
  );

  let proposals: readonly IngredientStrengthProposal[] = [];
  let dropped = 0;

  for (const batch of chunk(inputs, BATCH_SIZE)) {
    const whole = await withRetry(`Batch starting with "${batch[0]?.name}"`, () =>
      proposeBatch(anthropic, batch),
    );
    if (!whole) {
      console.warn(`Retrying the batch starting with "${batch[0]?.name}" in small groups.`);
    }
    const parts: readonly GroupOutcome[] = whole
      ? [{ result: whole, size: batch.length, first: batch[0]?.name ?? "" }]
      : await proposeInSmallGroups(anthropic, batch);

    for (const part of parts) {
      if (part.result) {
        proposals = sortForReview([...proposals, ...part.result]);
      } else {
        dropped += part.size;
        console.error(
          `Dropped the group starting with "${part.first}" after ${MAX_RETRIES} failed attempts.`,
        );
      }
    }
    writeReviewFile(REVIEW_FILE_PATH, proposals);
    console.log(`Proposed ${proposals.length} of ${inputs.length}.`);
  }

  const toCheck = proposals.filter((p) => p.needsCheck).length;
  console.log(
    `Done. ${proposals.length} proposals in ${REVIEW_FILE_PATH} (${toCheck} marked needsCheck, ` +
      `listed first).` +
      (dropped > 0 ? ` ${dropped} ingredients dropped; apply, then rerun to retry them.` : "") +
      " Review the file, then run apply-ingredient-strength.",
  );
}

main();
