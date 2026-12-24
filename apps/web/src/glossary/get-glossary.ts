import { cache } from "react";
import { fetchGlossary, type GlossaryTerm, type Locale } from "@bartendingapp/shared";
import { supabasePublic } from "@/lib/supabase-public";

const NO_TERMS: readonly GlossaryTerm[] = [];

/**
 * The terms linkable in `locale`, read once per request (spec 0084 AC-8).
 * A failed read gives no terms, so the text renders exactly as before, with
 * no message (AC-10). React `cache` keeps it to one report per page load.
 */
export const getGlossary = cache(async (locale: Locale): Promise<readonly GlossaryTerm[]> => {
  const result = await fetchGlossary(supabasePublic, locale);
  if (result.ok) {
    return result.value;
  }
  // TODO: report to Sentry (tagged feature: glossary, fixed fingerprint) once
  // it's installed (scope feature 20, not yet built).
  console.error("[glossary] fetch_glossary failed", { locale, cause: result.cause });
  return NO_TERMS;
});
