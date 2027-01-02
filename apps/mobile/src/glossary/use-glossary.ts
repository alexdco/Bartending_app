import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchGlossary, type GlossaryTerm, type Locale } from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";

/** The persisted query key prefix (spec 0084 AC-9); listed in `_layout.tsx`. */
export const GLOSSARY_QUERY_KEY_PREFIX = "glossary";

export const glossaryQueryKey = (locale: Locale) => [GLOSSARY_QUERY_KEY_PREFIX, locale] as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const NO_TERMS: readonly GlossaryTerm[] = [];

/**
 * The terms linkable in `locale`, the language the text is written in, not
 * the UI locale (AC-4). Read at most once per locale per 24 hours and
 * persisted, so later recipes and relaunches within the persister's 24 hour
 * `maxAge` link with no glossary request (AC-9). This does not make recipes
 * readable offline; the recipe screen owns that. A failed read gives no terms
 * and no message, so the text renders exactly as before (AC-10); terms
 * already loaded are kept.
 */
/** The glossary query, shared with the offline favorites prefetch (spec 0114 AC-5). */
export const glossaryQueryOptions = (locale: Locale) => ({
  queryKey: glossaryQueryKey(locale),
  queryFn: async (): Promise<readonly GlossaryTerm[]> => {
    const result = await fetchGlossary(supabase, locale);
    if (!result.ok) {
      throw result.cause ?? new Error("fetch_glossary failed");
    }
    return result.value;
  },
  staleTime: DAY_MS,
});

export function useGlossary(locale: Locale): readonly GlossaryTerm[] {
  const { data, error } = useQuery({
    ...glossaryQueryOptions(locale),
    gcTime: DAY_MS,
  });

  // Once per failure, not per render: the error object changes only when a
  // new attempt (after retries) fails.
  useEffect(() => {
    if (error) {
      // TODO: report to Sentry (tagged feature: glossary, fixed fingerprint)
      // once it's installed (scope feature 20, not yet built).
      console.error("[glossary] fetch_glossary failed", { locale, cause: error });
    }
  }, [error, locale]);

  return data ?? NO_TERMS;
}
