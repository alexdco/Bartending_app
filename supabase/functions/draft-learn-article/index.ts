// draft-learn-article: asks Claude Haiku for a Learn article body and summary
// from a title, category, and topic, for the admin to edit before saving.
// Spec: docs/specs/0069-admin-learn-articles/index.md (AC-10, AC-11, AC-14)
//
// - Admin only, checked with the caller's own JWT (is_current_user_admin).
//   Reads no data.
// - Writes nothing. The draft fills the admin form; only Save stores it.
// - One Haiku call with a forced tool, 45 second timeout, one retry. A
//   broken reply is a 502; a summary outside 70 to 160 characters is
//   returned as is, for the form's validation to flag.
// - Sentry: error codes only, never article text.
import { CLAUDE_HAIKU_MODEL } from "../_shared/claude-model.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@0.124.0";
import * as Sentry from "npm:@sentry/deno@10";
import {
  DRAFT_TOOL_NAME,
  draftUserText,
  parseArticleDraft,
  parseDraftRequest,
  SYSTEM_PROMPT,
} from "./article-draft.ts";

const MODEL = CLAUDE_HAIKU_MODEL;
const ANTHROPIC_TIMEOUT_MS = 45_000;

const DRAFT_TOOL: Anthropic.Tool = {
  name: DRAFT_TOOL_NAME,
  description: "Report the article draft.",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      bodyMarkdown: {
        type: "string",
        description: "The Markdown body, starting with a ## subheading.",
      },
      summary: { type: "string", description: "One plain text sentence, 70 to 160 characters." },
    },
    required: ["bodyMarkdown", "summary"],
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
    Sentry.captureException(error, { extra: context, tags: { feature: "learn" } });
  }
}

// The web app calls this straight from the browser, so it answers the CORS
// preflight and labels every response.
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "method not allowed" }, 405);
  }

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user || user.is_anonymous) {
    return jsonResponse({ error: "no active session" }, 401);
  }

  const { data: isAdmin, error: adminError } = await supabase.rpc("is_current_user_admin");

  if (adminError) {
    reportError(adminError, { stage: "admin_check" });
    return jsonResponse({ error: "admin check failed" }, 502);
  }

  if (isAdmin !== true) {
    return jsonResponse({ error: "not_admin" }, 403);
  }

  const request = parseDraftRequest(await req.json().catch(() => null));
  if (request.error !== null) {
    return jsonResponse({ error: request.error }, 400);
  }

  const anthropic = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });

  try {
    const message = await anthropic.messages.create(
      {
        model: MODEL,
        max_tokens: 4096,
        // Forced tool use needs thinking off; Haiku 5.5 allows that at its
        // default effort.
        thinking: { type: "disabled" },
        system: SYSTEM_PROMPT,
        tools: [DRAFT_TOOL],
        tool_choice: { type: "tool", name: DRAFT_TOOL_NAME },
        messages: [{ role: "user", content: draftUserText(request.data) }],
      },
      { timeout: ANTHROPIC_TIMEOUT_MS, maxRetries: 1 },
    );

    const draft = parseArticleDraft(message);
    if (draft.error !== null) {
      reportError(new Error("article draft rejected"), { stage: "parse", reason: draft.error });
      return jsonResponse({ error: "model_failed" }, 502);
    }

    return jsonResponse(draft.data, 200);
  } catch (error) {
    const status = error instanceof Anthropic.APIError ? error.status : undefined;
    reportError(error, { stage: "model", status });
    return jsonResponse({ error: "model_failed" }, 502);
  }
});
