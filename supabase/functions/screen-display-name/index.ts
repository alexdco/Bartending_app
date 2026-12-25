// screen-display-name: asks Claude Haiku whether a display name candidate is
// fit to show publicly, and records the verdict. Called by the database,
// never by a client.
// Spec: docs/specs/0068-display-name-screening/index.md (AC-2, AC-3, AC-10)
//
// - Two modes. POST {"user_id": "..."} comes from the insert and update
//   triggers on user_display_name_moderation (a new candidate) and screens
//   that one row. POST {} comes from the 5 minute cron and sweeps up to 20
//   rows pending for more than 2 minutes. Both claim through
//   claim_pending_display_names (a lease plus skip locked).
// - Per row: take one check from the daily cap (reserve_display_name_screening,
//   DISPLAY_NAME_SCREENING_DAILY_CAP or 300), ask Haiku, and record the verdict
//   with the submitted_at the claim returned, so a verdict for an older
//   candidate is discarded. Past the cap the row is recorded `skipped` and
//   stays pending. Any model error, timeout, or unreadable answer is `failed`
//   and stays pending, never `allowed` (invariant 7, fails closed).
// - The sweep runs rows one at a time and stops after 3 failed model calls in
//   a row (a circuit breaker), so an outage doesn't burn the cap in one run.
//   Rows it didn't reach are released for the next sweep.
// - Sentry: user ids only, never names.
// - Only the database may call this: the caller must present the legacy
//   service role key or a new `sb_secret_...` key, as a Bearer token or an
//   `apikey` header, checked in constant time (as screen-recipe-submission).
import { CLAUDE_HAIKU_MODEL } from "../_shared/claude-model.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@0.124.0";
import * as Sentry from "npm:@sentry/deno@10";
import {
  NAME_SYSTEM_PROMPT,
  NAME_VERDICT_TOOL_NAME,
  nameScreeningDailyCap,
  nameScreeningText,
  parseNameVerdict,
  shouldTripBreaker,
  type NameVerdict,
} from "./name-verdict.ts";

const SWEEP_LIMIT = 20;
const DEFAULT_MODEL = CLAUDE_HAIKU_MODEL;
const ANTHROPIC_TIMEOUT_MS = 15_000;

const NAME_VERDICT_TOOL: Anthropic.Tool = {
  name: NAME_VERDICT_TOOL_NAME,
  description: "Report whether the display name can be shown publicly.",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["allow", "flag"] },
      categories: { type: "array", items: { type: "string" } },
      note: { type: "string" },
    },
    required: ["verdict", "categories", "note"],
    additionalProperties: false,
  },
};

const sentryDsn = Deno.env.get("SENTRY_DSN");
if (sentryDsn) {
  Sentry.init({ dsn: sentryDsn });
}

function reportError(error: unknown, context: Record<string, unknown>) {
  console.error(error, context);
  if (sentryDsn) {
    Sentry.captureException(error, { extra: context, tags: { feature: "display_names" } });
  }
}

function reportWarning(message: string, context: Record<string, unknown>) {
  console.warn(message, context);
  if (sentryDsn) {
    Sentry.captureMessage(message, {
      level: "warning",
      extra: context,
      tags: { feature: "display_names" },
    });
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

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function readUserId(req: Request): Promise<string | null> {
  try {
    const body = await req.json();
    return typeof body?.user_id === "string" && UUID_PATTERN.test(body.user_id)
      ? body.user_id
      : null;
  } catch {
    return null;
  }
}

interface Claimed {
  user_id: string;
  submitted_at: string;
  candidate: string;
}

/** stale is a verdict discarded because the candidate changed since the claim. */
type RowOutcome = "screened" | "flagged" | "failed" | "skipped" | "stale" | "deferred";

async function askModel(anthropic: Anthropic, model: string, row: Claimed): Promise<NameVerdict> {
  try {
    const message = await anthropic.messages.create(
      {
        model,
        max_tokens: 200,
        // Forced tool use needs thinking off.
        thinking: { type: "disabled" },
        system: NAME_SYSTEM_PROMPT,
        tools: [NAME_VERDICT_TOOL],
        tool_choice: { type: "tool", name: NAME_VERDICT_TOOL_NAME },
        messages: [{ role: "user", content: nameScreeningText(row.candidate) }],
      },
      { timeout: ANTHROPIC_TIMEOUT_MS, maxRetries: 0 },
    );
    return parseNameVerdict(message);
  } catch (error) {
    const status = error instanceof Anthropic.APIError ? error.status : undefined;
    console.error("screen-display-name: model call failed", { userId: row.user_id, status });
    return { outcome: "failed", reason: status ? `api_${status}` : "api_error" };
  }
}

async function record(
  supabase: SupabaseClient,
  row: Claimed,
  outcome: "allowed" | "flagged" | "failed" | "skipped",
  note: string | null = null,
): Promise<RowOutcome> {
  const { data: result, error } = await supabase.rpc("record_display_name_screening", {
    p_user_id: row.user_id,
    p_submitted_at: row.submitted_at,
    p_outcome: outcome,
    p_note: note,
  });

  if (error) {
    reportError(error, { stage: "record", userId: row.user_id, outcome });
    return "failed";
  }

  // null: replaced, cancelled, or cleared since the claim. A quiet no op.
  if (result === null) return "stale";

  if (outcome === "allowed") return "screened";
  if (outcome === "flagged") {
    reportWarning("display name flagged", { userId: row.user_id });
    return "flagged";
  }
  return outcome;
}

/** One row, plus whether the model was actually called (for the breaker). */
async function screenRow(
  supabase: SupabaseClient,
  anthropic: Anthropic,
  model: string,
  dailyCap: number,
  row: Claimed,
): Promise<{ outcome: RowOutcome; model: "ok" | "failed" | null }> {
  const { data: reserved, error: reserveError } = await supabase.rpc(
    "reserve_display_name_screening",
    { p_cap: dailyCap },
  );
  if (reserveError) {
    reportError(reserveError, { stage: "reserve", userId: row.user_id });
    return { outcome: await record(supabase, row, "failed"), model: null };
  }
  if (reserved !== true) {
    // AC-10: past the cap the candidate stays pending, unpublished.
    return { outcome: await record(supabase, row, "skipped"), model: null };
  }

  const verdict = await askModel(anthropic, model, row);
  if (verdict.outcome === "failed") {
    console.warn("screen-display-name: verdict failed", {
      userId: row.user_id,
      reason: verdict.reason,
    });
    return { outcome: await record(supabase, row, "failed"), model: "failed" };
  }

  return { outcome: await record(supabase, row, verdict.outcome, verdict.note), model: "ok" };
}

/** Sequential so the breaker can stop the run; rows it skips are released. */
async function screenAll(
  supabase: SupabaseClient,
  anthropic: Anthropic,
  model: string,
  dailyCap: number,
  rows: readonly Claimed[],
): Promise<RowOutcome[]> {
  const outcomes: RowOutcome[] = [];
  const modelOutcomes: ("ok" | "failed")[] = [];

  for (const row of rows) {
    if (shouldTripBreaker(modelOutcomes)) {
      // Release the lease without counting an attempt.
      await record(supabase, row, "skipped");
      outcomes.push("deferred");
      continue;
    }

    try {
      const result = await screenRow(supabase, anthropic, model, dailyCap, row);
      outcomes.push(result.outcome);
      if (result.model) modelOutcomes.push(result.model);
    } catch (error) {
      reportError(error, { stage: "screen", userId: row.user_id });
      outcomes.push("failed");
    }
  }

  return outcomes;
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
    console.warn("screen-display-name: unauthorized", {
      hasLegacyServiceRoleKey: (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").length > 0,
      hasSecretKeys: (Deno.env.get("SUPABASE_SECRET_KEYS") ?? "").length > 0,
      acceptedShapes: accepted.map(keyShape),
      presentedShapes: presented.map(keyShape),
    });
    return jsonResponse({ error: "unauthorized" }, 401);
  }

  const userId = await readUserId(req);
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, matchedKey);
  const anthropic = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });
  const model = Deno.env.get("DISPLAY_NAME_SCREENING_MODEL") || DEFAULT_MODEL;
  const dailyCap = nameScreeningDailyCap(Deno.env.get("DISPLAY_NAME_SCREENING_DAILY_CAP"));

  const { data: claimed, error: claimError } = await supabase.rpc("claim_pending_display_names", {
    p_user_id: userId,
    p_limit: SWEEP_LIMIT,
  });

  if (claimError) {
    reportError(claimError, { stage: "claim", userId });
    return jsonResponse({ error: "failed to claim display names" }, 500);
  }

  const rows: Claimed[] = claimed ?? [];
  const outcomes = await screenAll(supabase, anthropic, model, dailyCap, rows);

  const count = (outcome: RowOutcome) => outcomes.filter((value) => value === outcome).length;
  const summary = {
    screened: count("screened") + count("flagged"),
    flagged: count("flagged"),
    failed: count("failed"),
    skipped: count("skipped"),
  };

  if (summary.skipped > 0) {
    reportWarning("display name screening daily cap reached", {
      skipped: summary.skipped,
      cap: dailyCap,
    });
  }
  if (count("deferred") > 0) {
    reportWarning("display name screening circuit breaker tripped", {
      deferred: count("deferred"),
    });
  }

  console.log("screen-display-name: run complete", {
    mode: userId ? "user" : "sweep",
    claimed: rows.length,
    stale: count("stale"),
    deferred: count("deferred"),
    ...summary,
  });
  return jsonResponse(summary, 200);
});
