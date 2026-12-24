"use server";

// Glossary admin writes (spec 0088). These run as server actions so the
// server can refresh the cached Learn pages after a write (AC-10), and so the
// shared validator runs against fresh forms from the database before the RPC
// (AC-13). Each action checks the session is a non anonymous admin first; the
// RPCs check again and are the real boundary. Expected failures come back as
// { ok: false, reason }, never thrown.

import { revalidatePath } from "next/cache";
import {
  checkGlossaryLocale,
  deleteAdminGlossaryTerm,
  fetchGlossaryCheckInputs,
  fetchGlossaryDraftSamples,
  fetchGlossaryOtherForms,
  isAdmin,
  isUuid,
  NON_DEFAULT_LOCALES,
  saveAdminGlossaryTerm,
  setAdminGlossaryTermLinked,
  SUPPORTED_LOCALES,
  toGlossaryCheckTexts,
  toGlossarySavePayload,
  validateGlossaryTermDraft,
  type GlossaryIssue,
  type GlossaryLocaleCheck,
  type GlossaryLocaleDraft,
  type GlossaryTermDraft,
  type Locale,
} from "@bartendingapp/shared";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export type GlossaryActionFailure = {
  readonly ok: false;
  readonly reason: "forbidden" | "stale" | "invalid" | "error";
  /** For invalid: which field message to show (AC-5, AC-9), or the validator's issues. */
  readonly code?: "slugTaken" | "formTaken" | "validation" | "other";
  readonly issues?: readonly GlossaryIssue[];
  readonly message: string;
};

const FORBIDDEN: GlossaryActionFailure = { ok: false, reason: "forbidden", message: "forbidden" };

async function adminClient() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) return null;
  return (await isAdmin(supabase, user.id)) ? supabase : null;
}

// Every locale, category, and article page under the Learn layout, as spec
// 0069 does. Recipe pages read the glossary per request already.
function revalidateLearn(): void {
  revalidatePath("/[locale]/learn", "layout");
}

// Interim until Sentry lands on web (feature 20), as spec 0084 notes.
function logFailure(action: string, failure: GlossaryActionFailure): void {
  if (failure.reason === "error")
    console.error(`[glossary admin] ${action} failed:`, failure.message);
}

export interface SaveGlossaryTermInput {
  /** Null to create. */
  readonly termId: string | null;
  /** Required with termId: updated_at exactly as it was read (AC-11). */
  readonly expectedUpdatedAt: string | null;
  readonly draft: GlossaryTermDraft;
  /** Locales filled by an AI draft since load, or ticked "Still correct" (AC-7). */
  readonly markCurrent: readonly Locale[];
}

export type SaveGlossaryTermResult =
  { readonly ok: true; readonly id: string; readonly updatedAt: string } | GlossaryActionFailure;

export async function saveGlossaryTerm(
  input: SaveGlossaryTermInput,
): Promise<SaveGlossaryTermResult> {
  const supabase = await adminClient();
  if (!supabase) return FORBIDDEN;

  if (input.termId !== null && (!isUuid(input.termId) || !input.expectedUpdatedAt)) {
    return { ok: false, reason: "invalid", code: "other", message: "missing id or updated_at" };
  }
  // A new term carries its slug; an edit never writes one.
  const draft: GlossaryTermDraft =
    input.termId === null
      ? { ...input.draft, slug: input.draft.slug ?? "" }
      : { ...input.draft, slug: null };

  const others = await fetchGlossaryOtherForms(supabase, input.termId);
  if (!others.ok) {
    const failure: GlossaryActionFailure = { ok: false, reason: "error", message: others.message };
    logFailure("save", failure);
    return failure;
  }
  const validation = validateGlossaryTermDraft(draft, others.forms);
  if (validation.errors.length > 0) {
    return {
      ok: false,
      reason: "invalid",
      code: "validation",
      issues: validation.errors,
      message: "validation failed",
    };
  }

  const result = await saveAdminGlossaryTerm(supabase, {
    termId: input.termId,
    expectedUpdatedAt: input.termId === null ? null : input.expectedUpdatedAt,
    payload: toGlossarySavePayload(draft, new Set(input.markCurrent)),
  });
  if (result.ok) {
    revalidateLearn();
    return result;
  }
  const failure: GlossaryActionFailure =
    result.reason === "invalid"
      ? { ok: false, reason: "invalid", code: result.code, message: result.message }
      : { ok: false, reason: result.reason, message: result.message };
  logFailure("save", failure);
  return failure;
}

export type SetGlossaryTermLinkedResult =
  { readonly ok: true; readonly updatedAt: string } | GlossaryActionFailure;

/** Hide or Show from the list (AC-3). */
export async function setGlossaryTermLinked(input: {
  readonly termId: string;
  readonly linked: boolean;
  readonly expectedUpdatedAt: string;
}): Promise<SetGlossaryTermLinkedResult> {
  const supabase = await adminClient();
  if (!supabase) return FORBIDDEN;
  if (!isUuid(input.termId))
    return { ok: false, reason: "invalid", code: "other", message: "invalid id" };

  const result = await setAdminGlossaryTermLinked(supabase, input);
  if (result.ok) {
    revalidateLearn();
    return result;
  }
  const failure: GlossaryActionFailure = {
    ok: false,
    reason: result.reason,
    message: result.message,
  };
  logFailure("hide or show", failure);
  return failure;
}

export type DeleteGlossaryTermResult = { readonly ok: true } | GlossaryActionFailure;

/** Delete term (AC-12). A term already gone counts as success. */
export async function deleteGlossaryTerm(termId: string): Promise<DeleteGlossaryTermResult> {
  const supabase = await adminClient();
  if (!supabase) return FORBIDDEN;
  if (!isUuid(termId))
    return { ok: false, reason: "invalid", code: "other", message: "invalid id" };

  const result = await deleteAdminGlossaryTerm(supabase, termId);
  if (result.ok) {
    revalidateLearn();
    return result;
  }
  const failure: GlossaryActionFailure = {
    ok: false,
    reason: result.reason,
    message: result.message,
  };
  logFailure("delete", failure);
  return failure;
}

export type CheckGlossaryFormsResult =
  | {
      readonly ok: true;
      readonly locales: Readonly<Partial<Record<Locale, GlossaryLocaleCheck>>>;
    }
  | GlossaryActionFailure;

/**
 * The AC-9 form checks for the requested locales of the term on screen: all
 * 9 when the editor opens, one after an edit. Read fresh on every call, so a
 * count is never stale.
 */
export async function checkGlossaryForms(input: {
  readonly termId: string | null;
  readonly locales: readonly Locale[];
  readonly draft: GlossaryTermDraft;
}): Promise<CheckGlossaryFormsResult> {
  const supabase = await adminClient();
  if (!supabase) return FORBIDDEN;
  if (input.termId !== null && !isUuid(input.termId)) {
    return { ok: false, reason: "invalid", code: "other", message: "invalid id" };
  }
  const locales = SUPPORTED_LOCALES.filter((locale) => input.locales.includes(locale));

  const inputs = await fetchGlossaryCheckInputs(supabase, locales, input.termId);
  if (!inputs.ok) {
    const failure: GlossaryActionFailure = { ok: false, reason: "error", message: inputs.message };
    logFailure("form check", failure);
    return failure;
  }
  return {
    ok: true,
    locales: Object.fromEntries(
      locales.map((locale) => [
        locale,
        checkGlossaryLocale({
          locale,
          forms: input.draft.locales[locale]?.forms ?? [],
          linkInText: input.draft.linkInText,
          otherTerms: inputs.otherTermsByLocale[locale] ?? [],
          texts: toGlossaryCheckTexts(inputs.textsByLocale[locale] ?? []),
          names: inputs.namesByLocale[locale] ?? [],
        }),
      ]),
    ),
  };
}

export type DraftGlossaryTranslationsResult =
  | {
      readonly ok: true;
      readonly locales: Readonly<Partial<Record<Locale, GlossaryLocaleDraft>>>;
      /** 0 shows "No sample recipes, check the forms closely". */
      readonly sampleCount: number;
    }
  | {
      readonly ok: false;
      readonly reason: "forbidden" | "invalid" | "failed";
      readonly message: string;
    };

const isDraftEntry = (value: unknown): value is GlossaryLocaleDraft => {
  if (typeof value !== "object" || value === null) return false;
  const { name, definition, forms } = value as Record<string, unknown>;
  return (
    typeof name === "string" &&
    typeof definition === "string" &&
    Array.isArray(forms) &&
    forms.every((form) => typeof form === "string")
  );
};

/**
 * AC-8: picks up to 6 sample recipes for the English forms on screen and asks
 * the admin only draft-glossary-translations Edge Function, with this
 * admin's session, for the requested locales. Saves nothing.
 */
export async function draftGlossaryTranslations(input: {
  readonly slug: string | null;
  readonly english: GlossaryLocaleDraft;
  readonly locales: readonly Locale[];
}): Promise<DraftGlossaryTranslationsResult> {
  const supabase = await adminClient();
  if (!supabase) return { ok: false, reason: "forbidden", message: "forbidden" };
  const locales = NON_DEFAULT_LOCALES.filter((locale) => input.locales.includes(locale));
  if (locales.length === 0) return { ok: false, reason: "invalid", message: "no locales" };

  const samples = await fetchGlossaryDraftSamples(supabase, input.english.forms, locales);
  if (!samples.ok) {
    console.error("[glossary admin] draft samples failed:", samples.message);
    return { ok: false, reason: "failed", message: samples.message };
  }

  const { data, error } = await supabase.functions.invoke<unknown>("draft-glossary-translations", {
    body: {
      slug: input.slug,
      english: {
        name: input.english.name.trim(),
        definition: input.english.definition.trim(),
        forms: input.english.forms,
      },
      locales,
      examples: samples.samples,
    },
  });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === 403 || status === 401) {
      return { ok: false, reason: "forbidden", message: "not_admin" };
    }
    if (status === 400) return { ok: false, reason: "invalid", message: "bad_request" };
    console.error("[glossary admin] draft failed:", status ?? error.message);
    return { ok: false, reason: "failed", message: "model_failed" };
  }

  const reply = (data as { locales?: unknown } | null)?.locales;
  const entries =
    typeof reply === "object" && reply !== null ? (reply as Record<string, unknown>) : {};
  if (!locales.every((locale) => isDraftEntry(entries[locale]))) {
    console.error("[glossary admin] draft failed: malformed reply");
    return { ok: false, reason: "failed", message: "model_failed" };
  }
  return {
    ok: true,
    locales: Object.fromEntries(
      locales.map((locale) => {
        const entry = entries[locale] as GlossaryLocaleDraft;
        return [locale, { name: entry.name, definition: entry.definition, forms: entry.forms }];
      }),
    ),
    sampleCount: samples.samples.length,
  };
}
