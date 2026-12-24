// auto-pair-recipes: once a day, asks Claude Haiku to pick foods for live
// recipes that have no pairings yet, and publishes the picks without review.
// Triggered by a pg_cron job, never by a client.
// Spec: docs/specs/0085-food-pairing-suggestions/index.md (amendment, AC-13 to AC-16)
//
// - Reads at most MAX_RECIPES_PER_RUN live recipes with pairings_reviewed_at
//   null, created at least an hour ago, ordered pairings_attempted_at nulls
//   first, created_at, id, so a recipe that keeps failing moves back.
// - Batches of 10 with the same prompt, inputs, and food list as
//   propose-recipe-pairings (the prompt is a hand copy in pairing-checks.ts,
//   kept equal by its drift test). Stamps pairings_attempted_at on a batch
//   right before its first attempt.
// - A batch that errors or returns a different id set is retried up to 3
//   times, then skipped. Each recipe's picks get the AC-8 check; a failing
//   recipe is dropped alone. Skipped and dropped recipes stay unpaired and
//   each is one Sentry event. Valid picks, "none" included, go to
//   apply_auto_recipe_pairings in one call, which skips any recipe settled
//   or deleted meanwhile.
// - Time budget: no Haiku attempt starts after TIME_BUDGET_MS; each call has
//   CALL_TIMEOUT_MS and the SDK's own retries are off, so a run ends in about
//   130 seconds with at most 12 Haiku calls. Unsent recipes are deferred.
// - POST {"dryRun": true} does everything except stamping and writing, and
//   returns the picks with their reasons.
// - Only the scheduled pg_cron job may call this: the caller must present the
//   legacy service role key or any SUPABASE_SECRET_KEYS value, as a Bearer
//   token or an apikey header, checked in constant time (the
//   cleanup-orphan-recipe-images pattern). Never logs a key, only its shape.
import { CLAUDE_HAIKU_MODEL } from "../_shared/claude-model.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@0.124.0";
import { zodOutputFormat } from "npm:@anthropic-ai/sdk@0.124.0/helpers/zod";
// The SDK zod helper needs the zod v4 API; plain `npm:zod@3` crashes it at runtime.
import { z } from "npm:zod@3.25.76/v4";
import * as Sentry from "npm:@sentry/deno@10";
import {
  buildRecipePairingSystemPrompt,
  checkRecipePicks,
  describeRecipeForPairing,
  orderFoods,
  type PairingIngredientRow,
  type PairingPromptFood,
  type PairingPromptRecipe,
  recipeIngredientLines,
  runCounts,
  sameIdSet,
} from "./pairing-checks.ts";

const JOB = "auto-pair-recipes";
// The same model and batch size as propose-recipe-pairings.
const MODEL = CLAUDE_HAIKU_MODEL;
const BATCH_SIZE = 10;
const MAX_RECIPES_PER_RUN = 30;
const MAX_ATTEMPTS_PER_BATCH = 4; // the first try plus 3 retries
const TIME_BUDGET_MS = 100_000;
const CALL_TIMEOUT_MS = 30_000;
const MIN_RECIPE_AGE_MS = 60 * 60 * 1000;
const PAGE_SIZE = 1000;

const sentryDsn = Deno.env.get("SENTRY_DSN");
if (sentryDsn) {
  Sentry.init({ dsn: sentryDsn });
}

function report(error: unknown, extra: Record<string, unknown>) {
  console.error(`${JOB}:`, error, extra);
  if (sentryDsn) {
    Sentry.captureException(error, { tags: { job: JOB }, extra });
  }
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const length = Math.max(aBytes.length, bBytes.length);
  let mismatch = aBytes.length === bBytes.length ? 0 : 1;
  for (let i = 0; i < length; i++) {
    mismatch |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return mismatch === 0;
}

/** The legacy service role key plus every named key in SUPABASE_SECRET_KEYS. */
function acceptedKeys(): string[] {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  let secretKeys: string[] = [];
  try {
    const parsed = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    secretKeys = Object.values(parsed).filter((key): key is string => typeof key === "string");
  } catch {
    // Not set or not JSON: only the legacy key is accepted.
  }
  return [legacy, ...secretKeys].filter((key) => key.length > 0);
}

function presentedKeys(req: Request): string[] {
  const authHeader = req.headers.get("Authorization") ?? "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : "";
  return [bearer, req.headers.get("apikey") ?? ""].filter((key) => key.length > 0);
}

/** "jwt", "sb_secret", or "other", plus length: enough to diagnose, never the key. */
function keyShape(key: string): string {
  const kind = key.startsWith("eyJ") ? "jwt" : key.startsWith("sb_secret_") ? "sb_secret" : "other";
  return `${kind}:${key.length}`;
}

async function readDryRun(req: Request): Promise<boolean> {
  try {
    const body = await req.json();
    return body?.dryRun === true;
  } catch {
    return false;
  }
}

const chunk = <T>(items: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, i * size + size),
  );

type QueuedRecipe = PairingPromptRecipe;

interface Pick {
  readonly id: string;
  readonly name: string;
  readonly foodIds: readonly string[];
  readonly reasons: readonly string[];
  readonly noneReason: string | null;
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

type PairingReply = z.infer<ReturnType<typeof responseSchema>>;

/** Every food on the list, paged like the script's fetchAllRows. */
async function readFoods(supabase: SupabaseClient): Promise<readonly PairingPromptFood[]> {
  let rows: { id: string; name: string; food_group: string; sort_order: number }[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("pairing_foods")
      .select("id, name, food_group, sort_order")
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows = [...rows, ...(data ?? [])];
    if ((data ?? []).length < PAGE_SIZE) break;
  }
  return orderFoods(rows);
}

/** The queue (AC-13), with each recipe's taste axes and ingredient lines. */
async function readQueue(supabase: SupabaseClient): Promise<readonly QueuedRecipe[]> {
  const cutoff = new Date(Date.now() - MIN_RECIPE_AGE_MS).toISOString();
  const { data: recipes, error } = await supabase
    .from("recipes")
    .select("id, name, drink_style")
    .is("deleted_at", null)
    .is("pairings_reviewed_at", null)
    .lte("created_at", cutoff)
    .order("pairings_attempted_at", { ascending: true, nullsFirst: true })
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(MAX_RECIPES_PER_RUN);
  if (error) throw error;
  if (!recipes || recipes.length === 0) return [];

  const ids = recipes.map((r) => r.id as string);
  const [ingredients, axes] = await Promise.all([
    supabase
      .from("recipe_ingredients")
      .select("recipe_id, measure, sort_order, ingredients ( name )")
      .in("recipe_id", ids)
      .range(0, PAGE_SIZE - 1),
    supabase
      .from("recipe_taste_axes")
      .select("recipe_id, axis")
      .in("recipe_id", ids)
      .order("axis")
      .range(0, PAGE_SIZE - 1),
  ]);
  if (ingredients.error) throw ingredients.error;
  if (axes.error) throw axes.error;

  return recipes.map((r) => ({
    id: r.id,
    name: r.name,
    drinkStyle: r.drink_style ?? "unknown",
    axes: (axes.data ?? [])
      .filter((a) => a.recipe_id === r.id && typeof a.axis === "string")
      .map((a) => a.axis as string),
    ingredients: recipeIngredientLines(
      (ingredients.data ?? []).filter(
        (row) => row.recipe_id === r.id,
      ) as unknown as PairingIngredientRow[],
    ),
  }));
}

/** One Haiku call for one batch. Throws on any error or a reply with other ids. */
async function askHaiku(
  anthropic: Anthropic,
  foods: readonly PairingPromptFood[],
  batch: readonly QueuedRecipe[],
): Promise<PairingReply> {
  const [first, ...rest] = foods.map((f) => f.id);
  if (first === undefined) throw new Error("the food list is empty");
  const message = await anthropic.messages.parse({
    model: MODEL,
    max_tokens: 4096,
    system: buildRecipePairingSystemPrompt(foods),
    messages: [{ role: "user", content: batch.map(describeRecipeForPairing).join("\n---\n") }],
    output_config: { format: zodOutputFormat(responseSchema([first, ...rest])) },
  });
  const parsed = message.parsed_output;
  if (!parsed) {
    throw new Error(`no parseable response (stop_reason: ${message.stop_reason})`);
  }
  const sent = batch.map((r) => r.id);
  const returned = parsed.recipes.map((r) => r.id);
  if (!sameIdSet(sent, returned)) {
    throw new Error(
      `reply ids differ from the batch (sent ${sent.length}, got ${returned.length})`,
    );
  }
  return parsed;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return jsonResponse({ error: "method not allowed" }, 405);
  }

  const accepted = acceptedKeys();
  const presented = presentedKeys(req);
  const matchedKey = accepted.find((key) =>
    presented.some((candidate) => timingSafeEqual(candidate, key)),
  );

  if (!matchedKey) {
    console.warn(`${JOB}: unauthorized`, {
      hasLegacyServiceRoleKey: (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").length > 0,
      hasSecretKeys: (Deno.env.get("SUPABASE_SECRET_KEYS") ?? "").length > 0,
      acceptedShapes: accepted.map(keyShape),
      presentedShapes: presented.map(keyShape),
    });
    return jsonResponse({ error: "unauthorized" }, 401);
  }

  const started = Date.now();
  const dryRun = await readDryRun(req);
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, matchedKey, {
    auth: { persistSession: false },
  });

  let queue: readonly QueuedRecipe[];
  let foods: readonly PairingPromptFood[];
  try {
    queue = await readQueue(supabase);
    foods = queue.length === 0 ? [] : await readFoods(supabase);
  } catch (error) {
    report(error, { stage: "read", dryRun });
    return jsonResponse({ error: "failed to read recipes or foods" }, 500);
  }

  if (queue.length > 0 && foods.length === 0) {
    report(new Error("the food list is empty"), { stage: "read", dryRun });
    return jsonResponse({ error: "the food list is empty" }, 500);
  }

  const anthropic = new Anthropic({
    apiKey: Deno.env.get("ANTHROPIC_API_KEY"),
    maxRetries: 0,
    timeout: CALL_TIMEOUT_MS,
  });
  const allowedFoodIds = new Set(foods.map((f) => f.id));
  const overBudget = () => Date.now() - started >= TIME_BUDGET_MS;

  let picks: Pick[] = [];
  let failed = 0;
  let deferred = 0;
  let batchesSent = 0;
  let batchesSkipped = 0;

  for (const batch of chunk(queue, BATCH_SIZE)) {
    if (overBudget()) {
      // Never sent: left first in line, attempt stamp unchanged.
      deferred += batch.length;
      continue;
    }

    const ids = batch.map((r) => r.id);
    if (!dryRun) {
      const { error } = await supabase
        .from("recipes")
        .update({ pairings_attempted_at: new Date().toISOString() })
        .in("id", ids);
      if (error) {
        report(error, { stage: "stamp", recipeIds: ids });
        return jsonResponse({ error: "failed to stamp attempts" }, 500);
      }
    }
    batchesSent += 1;

    let reply: PairingReply | null = null;
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS_PER_BATCH && reply === null; attempt++) {
      if (overBudget()) break;
      try {
        reply = await askHaiku(anthropic, foods, batch);
      } catch (error) {
        lastError = error;
        console.warn(`${JOB}: batch attempt ${attempt} failed`, {
          recipeIds: ids,
          error: String(error),
        });
      }
    }

    if (reply === null) {
      batchesSkipped += 1;
      failed += batch.length;
      report(lastError ?? new Error("time budget ran out before the batch was answered"), {
        stage: "batch",
        recipeIds: ids,
      });
      continue;
    }

    for (const recipe of batch) {
      const entry = reply.recipes.find((r) => r.id === recipe.id);
      const foodIds = (entry?.pairings ?? []).map((p) => p.food_id as string);
      const verdict = checkRecipePicks(foodIds, allowedFoodIds);
      if (!verdict.ok) {
        failed += 1;
        report(new Error(`dropped picks: ${verdict.reason}`), {
          stage: "recipe",
          recipeIds: [recipe.id],
          foodIds,
        });
        continue;
      }
      const noneReason = foodIds.length === 0 ? (entry?.none_reason?.trim() ?? null) : null;
      if (noneReason !== null) {
        console.log(`${JOB}: none`, { recipeId: recipe.id, name: recipe.name, noneReason });
      }
      picks = [
        ...picks,
        {
          id: recipe.id,
          name: recipe.name,
          foodIds,
          reasons: (entry?.pairings ?? []).map((p) => p.reason.trim()),
          noneReason,
        },
      ];
    }
  }

  if (batchesSent > 0 && batchesSkipped === batchesSent) {
    const counts = runCounts({ considered: queue.length, deferred, failed, picks, appliedIds: [] });
    report(new Error("every batch failed"), { stage: "run", ...counts });
    return jsonResponse({ error: "every batch failed", ...counts }, 500);
  }

  if (dryRun) {
    const counts = runCounts({
      considered: queue.length,
      deferred,
      failed,
      picks,
      appliedIds: picks.map((p) => p.id),
    });
    const body = {
      ...counts,
      applied: 0,
      raced: 0,
      dryRun: true,
      picks: picks.map((p) => ({
        id: p.id,
        name: p.name,
        food_ids: p.foodIds,
        reasons: p.reasons,
        none_reason: p.noneReason,
      })),
    };
    console.log(`${JOB}: dry run`, body);
    return jsonResponse(body, 200);
  }

  let appliedIds: readonly string[] = [];
  if (picks.length > 0) {
    const { data, error } = await supabase.rpc("apply_auto_recipe_pairings", {
      proposals: picks.map((p) => ({ id: p.id, food_ids: p.foodIds })),
    });
    if (error) {
      report(error, { stage: "apply", recipeIds: picks.map((p) => p.id) });
      return jsonResponse({ error: "failed to apply pairings" }, 500);
    }
    appliedIds = (data ?? []) as string[];
  }

  const counts = runCounts({ considered: queue.length, deferred, failed, picks, appliedIds });
  console.log(`${JOB}: run complete`, counts);
  return jsonResponse(counts, 200);
});
