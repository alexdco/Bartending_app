// draft-glossary-translations: asks Claude Haiku for a glossary term's name,
// definition, and forms in the languages the admin asked for, for review in
// the glossary editor before saving.
// Spec: docs/specs/0088-glossary-admin-tab/index.md (AC-1, AC-8)
//
// - Admin only, checked with the caller's own JWT (is_current_user_admin).
//   Reads no data: the web server action sends the sample instructions, so
//   the matcher stays in packages/shared.
// - Writes nothing. The draft fills the editor; only Save stores it.
// - One Haiku call with a forced tool, 45 second timeout, one retry. A
//   broken reply is a 502; a draft that breaks a prompt rule is returned as
//   is, for the editor's validator to flag.
// - Sentry: error codes only, never term or recipe text.
import { CLAUDE_HAIKU_MODEL } from "../_shared/claude-model.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@0.124.0";
import * as Sentry from "npm:@sentry/deno@10";
import {
  DRAFT_TOOL_NAME,
  draftToolSchema,
  draftUserText,
  parseGlossaryDraft,
  parseGlossaryDraftRequest,
  SYSTEM_PROMPT,
} from "./glossary-draft.ts";

const MODEL = CLAUDE_HAIKU_MODEL;
const ANTHROPIC_TIMEOUT_MS = 45_000;

const sentryDsn = Deno.env.get("SENTRY_DSN");
if (sentryDsn) {
  Sentry.init({ dsn: sentryDsn });
}

function reportError(error: unknown, context: Record<string, unknown>) {
  console.error(error, context);
  if (sentryDsn) {
    Sentry.captureException(error, { extra: context, tags: { feature: "glossary" } });
  }
}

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

  const request = parseGlossaryDraftRequest(await req.json().catch(() => null));
  if (request.error !== null) {
    return jsonResponse({ error: request.error }, 400);
  }

  const anthropic = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });

  try {
    const message = await anthropic.messages.create(
      {
        model: MODEL,
        max_tokens: 8192,
        // Forced tool use needs thinking off; Haiku 5.5 allows that at its
        // default effort.
        thinking: { type: "disabled" },
        system: SYSTEM_PROMPT,
        tools: [
          {
            name: DRAFT_TOOL_NAME,
            description: "Report the glossary entry for each requested language.",
            strict: true,
            input_schema: draftToolSchema(request.data.locales) as Anthropic.Tool.InputSchema,
          },
        ],
        tool_choice: { type: "tool", name: DRAFT_TOOL_NAME },
        messages: [{ role: "user", content: draftUserText(request.data) }],
      },
      { timeout: ANTHROPIC_TIMEOUT_MS, maxRetries: 1 },
    );

    const draft = parseGlossaryDraft(message, request.data.locales);
    if (draft.error !== null) {
      reportError(new Error("glossary draft rejected"), { stage: "parse", reason: draft.error });
      return jsonResponse({ error: "model_failed" }, 502);
    }

    return jsonResponse({ locales: draft.data }, 200);
  } catch (error) {
    const status = error instanceof Anthropic.APIError ? error.status : undefined;
    reportError(error, { stage: "model", status });
    return jsonResponse({ error: "model_failed" }, 502);
  }
});
