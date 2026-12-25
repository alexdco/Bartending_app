"use client";

import { useEffect, useRef, useState } from "react";
import {
  SUPPORTED_LOCALES,
  type GlossaryLocaleCheck,
  type GlossaryTermDraft,
  type Locale,
} from "@bartendingapp/shared";
import { checkGlossaryForms } from "./glossary-actions";

// Spec 0088 AC-9: the editor's form checks. Every locale is checked when the
// editor opens; after that, a locale is checked 500 ms after its forms
// change, and every locale 500 ms after Link in text changes. A reply that
// arrives after a newer request for the same locale is dropped.

export type GlossaryLocaleCheckState =
  | { readonly status: "loading" }
  | { readonly status: "ok"; readonly result: GlossaryLocaleCheck }
  | { readonly status: "failed" };

const DEBOUNCE_MS = 500;

const formsKey = (draft: GlossaryTermDraft, locale: Locale): string =>
  JSON.stringify(draft.locales[locale].forms);

export function useGlossaryFormChecks(
  termId: string | null,
  draft: GlossaryTermDraft,
): Readonly<Partial<Record<Locale, GlossaryLocaleCheckState>>> {
  const [checks, setChecks] = useState<Partial<Record<Locale, GlossaryLocaleCheckState>>>({});
  /** What each locale was last checked with (forms, plus Link in text). */
  const checked = useRef<Partial<Record<Locale, string>>>({});
  /** The newest request per locale; older replies are dropped. */
  const latest = useRef<Partial<Record<Locale, number>>>({});
  const sequence = useRef(0);
  const draftRef = useRef(draft);
  // Declared before the check effect, so it runs first and the check reads this render's draft.
  useEffect(() => {
    draftRef.current = draft;
  });

  const signature = SUPPORTED_LOCALES.map(
    (locale) => `${locale}:${formsKey(draft, locale)}:${draft.linkInText}`,
  ).join("\n");

  useEffect(() => {
    const current = draftRef.current;
    const changed = SUPPORTED_LOCALES.filter(
      (locale) => checked.current[locale] !== `${formsKey(current, locale)}:${current.linkInText}`,
    );
    if (changed.length === 0) return;
    const firstRun = Object.keys(checked.current).length === 0;

    const run = () => {
      const request = ++sequence.current;
      const snapshot = draftRef.current;
      for (const locale of changed) {
        latest.current[locale] = request;
        checked.current[locale] = `${formsKey(snapshot, locale)}:${snapshot.linkInText}`;
      }
      setChecks((prev) => ({
        ...prev,
        ...Object.fromEntries(changed.map((locale) => [locale, { status: "loading" } as const])),
      }));
      const settle = (state: (locale: Locale) => GlossaryLocaleCheckState) =>
        setChecks((prev) => ({
          ...prev,
          ...Object.fromEntries(
            changed
              .filter((locale) => latest.current[locale] === request)
              .map((locale) => [locale, state(locale)]),
          ),
        }));
      checkGlossaryForms({ termId, locales: changed, draft: snapshot }).then(
        (result) =>
          settle((locale) => {
            const check = result.ok ? result.locales[locale] : undefined;
            return check ? { status: "ok", result: check } : { status: "failed" };
          }),
        () => settle(() => ({ status: "failed" })),
      );
    };

    if (firstRun) {
      run();
      return;
    }
    const timer = window.setTimeout(run, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [signature, termId]);

  return checks;
}
