// Propose step for spec 0107 (starter kit budget tier), AC-2.
// Asks Claude Haiku for a price tier (budget, mid, or premium) for every non
// staple alcoholic ingredient that has none yet, with a one line reason and a
// needsCheck flag. Writes the committed review file with the needsCheck rows
// first. Never writes to the database; apply-ingredient-price-tiers.ts does
// that after you review the file. A rerun after an apply proposes only the
// rows still unpriced.
//
// Usage (reads packages/shared/.env when present):
//   pnpm --filter @bartendingapp/shared propose-ingredient-price-tiers
//   --force   replace an existing review file (it never widens the set to priced rows)
import { createClient } from "@supabase/supabase-js";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { PRICE_TIER_BANDS_USD, PRICE_TIERS } from "@bartendingapp/shared/price-tier";
import { CLAUDE_HAIKU_MODEL } from "../src/claudeModel";
import type { Database } from "../src/database.types";
import { ALCOHOLIC_INGREDIENT_CATEGORIES } from "../src/ingredientCategory";
import {
  sortForReview,
  validateIngredientPriceTierProposals,
  type IngredientPriceTierProposal,
} from "../src/ingredientPriceTierProposals";
import {
  assertSameIds,
  chunk,
  committedReviewFilePath,
  fetchAllRows,
  MAX_RETRIES,
  refuseToOverwrite,
  requireEnv,
  withRetry,
  writeReviewFile,
} from "./review-file";

const REVIEW_FILE_PATH = committedReviewFilePath("ingredient-price-tier-proposals.json");
const BATCH_SIZE = 25;
/** A batch that fails every attempt is retried in groups this size, so one bad row drops few. */
const FALLBACK_BATCH_SIZE = 5;

const ResponseSchema = z.object({
  ingredients: z.array(
    z.object({
      id: z.string(),
      tier: z.enum(PRICE_TIERS),
      reason: z.string().describe("One short line on why, naming a typical bottle and price."),
      needsCheck: z.boolean(),
    }),
  ),
});

interface IngredientInput {
  readonly id: string;
  readonly name: string;
  readonly category: string | null;
}

const { low, high } = PRICE_TIER_BANDS_USD;

const PROMPT_RULES =
  `You sort cocktail ingredients into rough price tiers for a home bar starter kit. ` +
  `A tier describes the typical US shelf price of the common retail bottle of that ` +
  `ingredient: a 750 ml bottle for spirits, liqueurs, and wine; the usual small bottle ` +
  `for bitters; a single bottle or can for beer. Think of the bottle most home ` +
  `bartenders would buy for this ingredient, not the cheapest or the most luxurious one.\n\n` +
  `"budget": under $${low}. "mid": $${low} to $${high}. "premium": above $${high}.\n\n` +
  `Set "needsCheck" to true when the typical price sits close to $${low} or $${high} ` +
  `(so the tier could go either way), when the name is vague (like "Red wine" or ` +
  `"Whiskey"), or when the item is house made (an infusion, a homemade liqueur) or hard ` +
  `to buy in the US; otherwise false. Every row needs a tier, even an unfamiliar one: ` +
  `give your best guess and set needsCheck to true.\n\n` +
  `Give a one line reason for every row. Return one entry per ingredient, echoing its id ` +
  `exactly.`;

async function proposeBatch(
  anthropic: Anthropic,
  batch: readonly IngredientInput[],
): Promise<IngredientPriceTierProposal[]> {
  const list = batch
    .map((i) => `id: ${i.id}\nname: ${i.name}\ncategory: ${i.category ?? "unknown"}`)
    .join("\n---\n");

  const message = await anthropic.messages.parse({
    model: CLAUDE_HAIKU_MODEL,
    // Haiku 5.5 thinks by default; off keeps the token cap and latency down.
    thinking: { type: "disabled" },
    max_tokens: 8192,
    messages: [{ role: "user", content: `${PROMPT_RULES}\n\n${list}` }],
    output_config: { format: zodOutputFormat(ResponseSchema) },
  });

  const parsed = message.parsed_output;
  if (!parsed) {
    throw new Error(`no parseable response (stop_reason: ${message.stop_reason})`);
  }

  // A mismatch throws, so the attempt counts as failed and is retried.
  assertSameIds(
    batch.map((i) => i.id),
    parsed.ingredients.map((i) => i.id),
  );

  const inputs = new Map(batch.map((i) => [i.id, i]));
  const proposals = parsed.ingredients.map((item): IngredientPriceTierProposal => {
    const input = inputs.get(item.id);
    if (!input) throw new Error(`unknown id ${item.id}`);
    return {
      id: input.id,
      name: input.name,
      category: input.category,
      tier: item.tier,
      reason: item.reason,
      needsCheck: item.needsCheck,
    };
  });

  const validation = validateIngredientPriceTierProposals(proposals);
  if (!validation.ok) {
    throw new Error(`invalid proposals: ${validation.errors.join("; ")}`);
  }
  return [...validation.proposals];
}

interface GroupOutcome {
  readonly result: readonly IngredientPriceTierProposal[] | null;
  readonly batch: readonly IngredientInput[];
}

/** Sequential on purpose: keeps the request rate the same as the main loop. */
async function proposeInSmallGroups(
  anthropic: Anthropic,
  batch: readonly IngredientInput[],
): Promise<readonly GroupOutcome[]> {
  const outcomes: GroupOutcome[] = [];
  for (const group of chunk(batch, FALLBACK_BATCH_SIZE)) {
    const result = await withRetry(`Group starting with "${group[0]?.name}"`, () =>
      proposeBatch(anthropic, group),
    );
    outcomes.push({ result, batch: group });
  }
  return outcomes;
}

async function main() {
  const force = process.argv.includes("--force");
  refuseToOverwrite(REVIEW_FILE_PATH, force);

  const env = requireEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY"]);
  const supabase = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

  // AC-2: non staple, alcoholic (a null category counts, as in SQL
  // is_alcoholic_category), and not priced yet.
  const alcoholic = [...ALCOHOLIC_INGREDIENT_CATEGORIES].join(",");
  const inputs: readonly IngredientInput[] = await fetchAllRows("ingredients", (from, to) =>
    supabase
      .from("ingredients")
      .select("id, name, category")
      .eq("is_staple", false)
      .is("price_tier", null)
      .or(`category.is.null,category.in.(${alcoholic})`)
      .order("name")
      .order("id")
      .range(from, to),
  );

  console.log(
    `Proposing price tiers for ${inputs.length} ingredients in batches of ${BATCH_SIZE}...`,
  );

  let proposals: readonly IngredientPriceTierProposal[] = [];
  let missing: readonly IngredientInput[] = [];

  for (const batch of chunk(inputs, BATCH_SIZE)) {
    const whole = await withRetry(`Batch starting with "${batch[0]?.name}"`, () =>
      proposeBatch(anthropic, batch),
    );
    if (!whole) {
      console.warn(`Retrying the batch starting with "${batch[0]?.name}" in groups of 5.`);
    }
    const parts: readonly GroupOutcome[] = whole
      ? [{ result: whole, batch }]
      : await proposeInSmallGroups(anthropic, batch);

    for (const part of parts) {
      if (part.result) {
        proposals = sortForReview([...proposals, ...part.result]);
      } else {
        missing = [...missing, ...part.batch];
        console.error(
          `Left out the group starting with "${part.batch[0]?.name}" after ${MAX_RETRIES} failed attempts.`,
        );
      }
    }
    writeReviewFile(REVIEW_FILE_PATH, proposals);
    console.log(`Proposed ${proposals.length} of ${inputs.length}.`);
  }

  const toCheck = proposals.filter((p) => p.needsCheck).length;
  console.log(
    `Done. ${proposals.length} proposals in ${REVIEW_FILE_PATH} (${toCheck} marked needsCheck, ` +
      "listed first). Review the file, then run apply-ingredient-price-tiers.",
  );
  if (missing.length > 0) {
    console.log(
      `${missing.length} ingredients are left out and stay unpriced; apply, then rerun to retry them:`,
    );
    for (const row of missing) console.log(`  - ${row.id} ${row.name}`);
  }
}

main();
