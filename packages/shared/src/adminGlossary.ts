// Glossary admin tab (spec 0088): the list and editor reads, the stale
// status of each translation (AC-7), the one validator the editor, the
// server action, and the seed script share (AC-6, AC-9), the suggested slug
// (AC-5), and the three admin RPC calls with their error mapping (AC-11,
// AC-13). Every function returns an explicit result and never throws.
// Spec: docs/specs/0088-glossary-admin-tab/index.md
import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid, type LearnArticleStatus } from "./adminLearnArticles";
import type { Database, Json } from "./database.types";
import { fetchAllRows } from "./fetchAllRows";
import { formOccurrenceCount, toGlossaryCheckTexts } from "./glossaryChecks";
import { foldGlossaryText, GLOSSARY_SUBSTRING_LOCALES, type GlossaryTerm } from "./glossary";
import { isSupportedLocale, NON_DEFAULT_LOCALES, SUPPORTED_LOCALES, type Locale } from "./locale";

// Limits (the database checks, AC-13) ------------------------------------------------

export const GLOSSARY_NAME_MAX = 60;
export const GLOSSARY_DEFINITION_MAX = 280;
export const GLOSSARY_FORM_MAX = 40;
export const GLOSSARY_CJK_FORM_MIN = 2;
export const GLOSSARY_SLUG_MAX = 60;

/** The database's slug rule. */
const SLUG_FORMAT = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Character count by code point, as Postgres `char_length` counts. */
export const glossaryCharLength = (text: string): number => [...text].length;

const errorMessage = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause);

// Status (AC-7) ------------------------------------------------------------------------

export type GlossaryLocaleStatus = "current" | "needsUpdate" | "missing";

/**
 * A non English locale's status: Missing with no row, Current when it was
 * written from the English row's present text, else Needs update.
 */
export function glossaryLocaleStatus(
  row: { readonly sourceEnHash: string | null } | undefined,
  enHash: string | null,
): GlossaryLocaleStatus {
  if (row === undefined) return "missing";
  return enHash !== null && row.sourceEnHash === enHash ? "current" : "needsUpdate";
}

// Learn article (the Read more picker) -------------------------------------------------

export interface AdminGlossaryArticle {
  readonly id: string;
  readonly title: string;
  readonly category: string;
  readonly status: LearnArticleStatus;
}

const toArticleStatus = (value: string): LearnArticleStatus =>
  value === "published" || value === "archived" ? value : "draft";

const toArticle = (
  raw: {
    readonly id: string;
    readonly title: string;
    readonly category: string;
    readonly status: string;
  } | null,
): AdminGlossaryArticle | null =>
  raw === null
    ? null
    : { id: raw.id, title: raw.title, category: raw.category, status: toArticleStatus(raw.status) };

export type AdminLearnArticleOptionsResult =
  | { readonly ok: true; readonly articles: readonly AdminGlossaryArticle[] }
  | { readonly ok: false; readonly message: string };

/** Every Learn article, any status, ordered by title, for the Read more picker (AC-4). */
export async function fetchAdminLearnArticleOptions(
  client: SupabaseClient<Database>,
): Promise<AdminLearnArticleOptionsResult> {
  const result = await fetchAllRows((from, to) =>
    client
      .from("learn_articles")
      .select("id, title, category, status")
      .order("title")
      .order("id")
      .range(from, to),
  );
  return result.ok
    ? { ok: true, articles: result.rows.map((row) => toArticle(row) as AdminGlossaryArticle) }
    : { ok: false, message: result.message };
}

// List (AC-2) ----------------------------------------------------------------------------

export interface AdminGlossaryListRow {
  readonly id: string;
  readonly slug: string;
  /** Null only if the term somehow has no English row. */
  readonly englishName: string | null;
  readonly linkInText: boolean;
  /** Exactly as read, the AC-11 stale check for Hide and Show. */
  readonly updatedAt: string;
  readonly statuses: Readonly<Record<Exclude<Locale, "en">, GlossaryLocaleStatus>>;
  /** Locales (English included) with a translation row and zero forms. */
  readonly noFormsCount: number;
  readonly learnArticle: AdminGlossaryArticle | null;
}

export type AdminGlossaryListResult =
  | { readonly ok: true; readonly rows: readonly AdminGlossaryListRow[] }
  | { readonly ok: false; readonly message: string };

interface ListTranslationShape {
  readonly locale: string;
  readonly name: string;
  readonly content_hash: string;
  readonly source_en_hash: string | null;
  readonly glossary_term_forms: readonly { readonly count: number }[];
}

/** Sorted by the English name (lowercased), then slug. */
export const compareGlossaryRows = (
  a: { readonly englishName: string | null; readonly slug: string },
  b: { readonly englishName: string | null; readonly slug: string },
): number => {
  const an = (a.englishName ?? "").toLowerCase();
  const bn = (b.englishName ?? "").toLowerCase();
  if (an !== bn) return an < bn ? -1 : 1;
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
};

/** Every term in one request, with its translation statuses and Read more article. */
export async function fetchAdminGlossaryList(
  client: SupabaseClient<Database>,
): Promise<AdminGlossaryListResult> {
  const result = await fetchAllRows((from, to) =>
    client
      .from("glossary_terms")
      .select(
        "id, slug, link_in_text, updated_at, learn_article:learn_articles(id, title, category, status), glossary_term_translations(locale, name, content_hash, source_en_hash, glossary_term_forms(count))",
      )
      .order("id")
      .range(from, to),
  );
  if (!result.ok) return { ok: false, message: result.message };
  const rows = result.rows.map((row): AdminGlossaryListRow => {
    const translations = row.glossary_term_translations as readonly ListTranslationShape[];
    const byLocale = new Map(translations.map((tr) => [tr.locale, tr]));
    const en = byLocale.get("en");
    const enHash = en?.content_hash ?? null;
    const statuses = Object.fromEntries(
      NON_DEFAULT_LOCALES.map((locale) => {
        const tr = byLocale.get(locale);
        return [
          locale,
          glossaryLocaleStatus(tr ? { sourceEnHash: tr.source_en_hash } : undefined, enHash),
        ];
      }),
    ) as Record<Exclude<Locale, "en">, GlossaryLocaleStatus>;
    return {
      id: row.id,
      slug: row.slug,
      englishName: en?.name ?? null,
      linkInText: row.link_in_text,
      updatedAt: row.updated_at,
      statuses,
      noFormsCount: translations.filter(
        (tr) => isSupportedLocale(tr.locale) && (tr.glossary_term_forms[0]?.count ?? 0) === 0,
      ).length,
      learnArticle: toArticle(row.learn_article),
    };
  });
  return { ok: true, rows: [...rows].sort(compareGlossaryRows) };
}

export interface AdminGlossaryListFilters {
  readonly query: string;
  readonly needsUpdate: boolean;
  readonly hidden: boolean;
  readonly noForms: boolean;
  readonly noReadMore: boolean;
}

/** The search and the four filters, all combined with AND (AC-2). */
export function filterAdminGlossaryRows(
  rows: readonly AdminGlossaryListRow[],
  filters: AdminGlossaryListFilters,
): readonly AdminGlossaryListRow[] {
  const needle = filters.query.trim().toLowerCase();
  return rows.filter(
    (row) =>
      (needle === "" ||
        (row.englishName ?? "").toLowerCase().includes(needle) ||
        row.slug.toLowerCase().includes(needle)) &&
      (!filters.needsUpdate || Object.values(row.statuses).some((s) => s !== "current")) &&
      (!filters.hidden || !row.linkInText) &&
      (!filters.noForms || row.noFormsCount > 0) &&
      (!filters.noReadMore || row.learnArticle === null || row.learnArticle.status !== "published"),
  );
}

// Editor detail (AC-4) ---------------------------------------------------------------------

export interface AdminGlossaryTranslation {
  readonly name: string;
  readonly definition: string;
  readonly contentHash: string;
  /** Null for English. */
  readonly sourceEnHash: string | null;
  /** Sorted, as stored. */
  readonly forms: readonly string[];
}

export interface AdminGlossaryTerm {
  readonly id: string;
  readonly slug: string;
  readonly linkInText: boolean;
  readonly learnArticleId: string | null;
  readonly createdAt: string;
  /** Exactly as read (never parsed), the AC-11 stale check. */
  readonly updatedAt: string;
  readonly translations: Readonly<Partial<Record<Locale, AdminGlossaryTranslation>>>;
}

export type AdminGlossaryTermResult =
  | { readonly ok: true; readonly term: AdminGlossaryTerm }
  | { readonly ok: false; readonly reason: "not_found" | "error"; readonly message: string };

/** One term with every translation and form. A malformed uuid or no row is `not_found`. */
export async function fetchAdminGlossaryTerm(
  client: SupabaseClient<Database>,
  id: string,
): Promise<AdminGlossaryTermResult> {
  if (!isUuid(id)) return { ok: false, reason: "not_found", message: "not found" };
  try {
    const { data, error } = await client
      .from("glossary_terms")
      .select(
        "id, slug, link_in_text, learn_article_id, created_at, updated_at, glossary_term_translations(locale, name, definition, content_hash, source_en_hash, glossary_term_forms(form))",
      )
      .eq("id", id)
      .maybeSingle();
    if (error) return { ok: false, reason: "error", message: error.message };
    if (data === null) return { ok: false, reason: "not_found", message: "not found" };
    const translations = Object.fromEntries(
      data.glossary_term_translations.flatMap((tr) =>
        isSupportedLocale(tr.locale)
          ? [
              [
                tr.locale,
                {
                  name: tr.name,
                  definition: tr.definition,
                  contentHash: tr.content_hash,
                  sourceEnHash: tr.source_en_hash,
                  forms: tr.glossary_term_forms
                    .map((f) => f.form)
                    .sort((a, b) => a.localeCompare(b)),
                },
              ],
            ]
          : [],
      ),
    ) as Partial<Record<Locale, AdminGlossaryTranslation>>;
    return {
      ok: true,
      term: {
        id: data.id,
        slug: data.slug,
        linkInText: data.link_in_text,
        learnArticleId: data.learn_article_id,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
        translations,
      },
    };
  } catch (cause) {
    return { ok: false, reason: "error", message: errorMessage(cause) };
  }
}

/** One form of another term, for the "Already a form of" check (AC-9). */
export interface GlossaryOtherForm {
  readonly termId: string;
  /** The other term's English name (every saved term has one). */
  readonly termName: string;
  readonly locale: Locale;
  readonly form: string;
}

export type GlossaryOtherFormsResult =
  | { readonly ok: true; readonly forms: readonly GlossaryOtherForm[] }
  | { readonly ok: false; readonly message: string };

/** Every stored form of every term except `termId` (null: no term excluded). */
export async function fetchGlossaryOtherForms(
  client: SupabaseClient<Database>,
  termId: string | null,
): Promise<GlossaryOtherFormsResult> {
  const [forms, names] = await Promise.all([
    fetchAllRows((from, to) =>
      client
        .from("glossary_term_forms")
        .select("term_id, locale, form")
        .order("id")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      client
        .from("glossary_term_translations")
        .select("term_id, name")
        .eq("locale", "en")
        .order("term_id")
        .range(from, to),
    ),
  ]);
  if (!forms.ok) return { ok: false, message: forms.message };
  if (!names.ok) return { ok: false, message: names.message };
  const nameOf = new Map(names.rows.map((row) => [row.term_id, row.name]));
  return {
    ok: true,
    forms: forms.rows.flatMap((row) =>
      row.term_id !== termId && isSupportedLocale(row.locale)
        ? [
            {
              termId: row.term_id,
              termName: nameOf.get(row.term_id) ?? row.term_id,
              locale: row.locale,
              form: row.form,
            },
          ]
        : [],
    ),
  };
}

// Draft and validation (AC-5, AC-6, AC-9) ------------------------------------------------

export interface GlossaryLocaleDraft {
  readonly name: string;
  readonly definition: string;
  readonly forms: readonly string[];
}

/** The term as it is on screen. */
export interface GlossaryTermDraft {
  /** Null when editing: the slug is never written after insert. */
  readonly slug: string | null;
  readonly linkInText: boolean;
  readonly learnArticleId: string | null;
  readonly locales: Readonly<Record<Locale, GlossaryLocaleDraft>>;
}

export const EMPTY_GLOSSARY_LOCALE: GlossaryLocaleDraft = { name: "", definition: "", forms: [] };

/** A non English locale whose name, definition, and forms are all blank is absent (AC-6). */
export const isGlossaryLocaleBlank = (entry: GlossaryLocaleDraft): boolean =>
  entry.name.trim() === "" && entry.definition.trim() === "" && entry.forms.length === 0;

export type GlossaryIssueCode =
  | "slugRequired"
  | "slugFormat"
  | "nameRequired"
  | "nameTooLong"
  | "definitionRequired"
  | "definitionTooLong"
  | "formBad"
  | "formTooShort"
  | "formDuplicate"
  | "formTakenByOther"
  | "neverLinks";

export interface GlossaryIssue {
  readonly code: GlossaryIssueCode;
  /** Null for the slug. */
  readonly locale: Locale | null;
  readonly field: "slug" | "name" | "definition" | "form" | "locale";
  /** The form a form issue is about. */
  readonly form?: string;
  /** For formTakenByOther: the other term's English name. */
  readonly other?: string;
}

export interface GlossaryValidation {
  /** Block a save. */
  readonly errors: readonly GlossaryIssue[];
  /** Never block a save. */
  readonly warnings: readonly GlossaryIssue[];
}

const folded = (text: string): string => foldGlossaryText(text).folded;

const localeIssues = (
  locale: Locale,
  entry: GlossaryLocaleDraft,
  otherForms: readonly GlossaryOtherForm[],
): GlossaryValidation => {
  if (locale !== "en" && isGlossaryLocaleBlank(entry)) return { errors: [], warnings: [] };
  const name = glossaryCharLength(entry.name.trim());
  const definition = glossaryCharLength(entry.definition.trim());
  const textErrors: readonly GlossaryIssue[] = [
    ...(name === 0 ? [{ code: "nameRequired" as const, locale, field: "name" as const }] : []),
    ...(name > GLOSSARY_NAME_MAX
      ? [{ code: "nameTooLong" as const, locale, field: "name" as const }]
      : []),
    ...(definition === 0
      ? [{ code: "definitionRequired" as const, locale, field: "definition" as const }]
      : []),
    ...(definition > GLOSSARY_DEFINITION_MAX
      ? [{ code: "definitionTooLong" as const, locale, field: "definition" as const }]
      : []),
  ];
  const others = new Map(
    otherForms.filter((o) => o.locale === locale).map((o) => [folded(o.form), o.termName]),
  );
  const formErrors = entry.forms.flatMap((form, index): readonly GlossaryIssue[] => {
    const length = glossaryCharLength(form);
    const key = folded(form);
    const duplicate = entry.forms.slice(0, index).some((earlier) => folded(earlier) === key);
    const other = others.get(key);
    return [
      ...(form !== form.trim() || length < 1 || length > GLOSSARY_FORM_MAX
        ? [{ code: "formBad" as const, locale, field: "form" as const, form }]
        : []),
      ...(GLOSSARY_SUBSTRING_LOCALES.includes(locale) && length < GLOSSARY_CJK_FORM_MIN
        ? [{ code: "formTooShort" as const, locale, field: "form" as const, form }]
        : []),
      ...(duplicate
        ? [{ code: "formDuplicate" as const, locale, field: "form" as const, form }]
        : []),
      ...(other !== undefined
        ? [{ code: "formTakenByOther" as const, locale, field: "form" as const, form, other }]
        : []),
    ];
  });
  const warnings: readonly GlossaryIssue[] =
    entry.forms.length === 0 && name > 0 && definition > 0
      ? [{ code: "neverLinks", locale, field: "locale" }]
      : [];
  return { errors: [...textErrors, ...formErrors], warnings };
};

/**
 * Every AC-6 and AC-9 error and warning for the term on screen. `otherForms`
 * are the stored forms of every other term. The editor runs it live, the
 * server action runs it again with fresh forms before the RPC.
 */
export function validateGlossaryTermDraft(
  draft: GlossaryTermDraft,
  otherForms: readonly GlossaryOtherForm[],
): GlossaryValidation {
  const slugErrors: readonly GlossaryIssue[] =
    draft.slug === null
      ? []
      : draft.slug === ""
        ? [{ code: "slugRequired", locale: null, field: "slug" }]
        : !SLUG_FORMAT.test(draft.slug) || glossaryCharLength(draft.slug) > GLOSSARY_SLUG_MAX
          ? [{ code: "slugFormat", locale: null, field: "slug" }]
          : [];
  const perLocale = SUPPORTED_LOCALES.map((locale) =>
    localeIssues(locale, draft.locales[locale], otherForms),
  );
  return {
    errors: [...slugErrors, ...perLocale.flatMap((v) => v.errors)],
    warnings: perLocale.flatMap((v) => v.warnings),
  };
}

/** True when the English name and definition can be saved (AC-8 enables AI draft on this). */
export const isGlossaryEnglishValid = (entry: GlossaryLocaleDraft): boolean => {
  const name = glossaryCharLength(entry.name.trim());
  const definition = glossaryCharLength(entry.definition.trim());
  return (
    name >= 1 &&
    name <= GLOSSARY_NAME_MAX &&
    definition >= 1 &&
    definition <= GLOSSARY_DEFINITION_MAX
  );
};

/**
 * The suggested slug for a new term (AC-5): lowercase, accents removed, every
 * run of other characters to one `-`, trimmed, cut to 60.
 */
export function suggestGlossarySlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, GLOSSARY_SLUG_MAX)
    .replace(/-+$/, "");
}

/**
 * The `admin_save_glossary_term` payload: English plus every non blank
 * locale, names and definitions trimmed. `markCurrent` is the locales filled
 * by an AI draft since load or ticked "Still correct" (AC-7).
 */
export function toGlossarySavePayload(
  draft: GlossaryTermDraft,
  markCurrent: ReadonlySet<Locale>,
): Json {
  const translations = SUPPORTED_LOCALES.filter(
    (locale) => locale === "en" || !isGlossaryLocaleBlank(draft.locales[locale]),
  ).map((locale) => ({
    locale,
    name: draft.locales[locale].name.trim(),
    definition: draft.locales[locale].definition.trim(),
    forms: [...draft.locales[locale].forms],
    mark_current: locale !== "en" && markCurrent.has(locale),
  }));
  return {
    ...(draft.slug === null ? {} : { slug: draft.slug }),
    link_in_text: draft.linkInText,
    learn_article_id: draft.learnArticleId,
    translations,
  };
}

/** The draft as stored, the editor's unchanged state. */
export function glossaryDraftFromTerm(term: AdminGlossaryTerm): GlossaryTermDraft {
  const locales = Object.fromEntries(
    SUPPORTED_LOCALES.map((locale) => {
      const tr = term.translations[locale];
      return [
        locale,
        tr ? { name: tr.name, definition: tr.definition, forms: tr.forms } : EMPTY_GLOSSARY_LOCALE,
      ];
    }),
  ) as Record<Locale, GlossaryLocaleDraft>;
  return {
    slug: null,
    linkInText: term.linkInText,
    learnArticleId: term.learnArticleId,
    locales,
  };
}

/** A new term: every locale blank, Link in text on (AC-5). */
export const EMPTY_GLOSSARY_DRAFT: GlossaryTermDraft = {
  slug: "",
  linkInText: true,
  learnArticleId: null,
  locales: Object.fromEntries(
    SUPPORTED_LOCALES.map((locale) => [locale, EMPTY_GLOSSARY_LOCALE]),
  ) as Record<Locale, GlossaryLocaleDraft>,
};

// Writes (AC-3, AC-6, AC-11, AC-12, AC-13) ---------------------------------------------------

export type GlossaryWriteFailure =
  | { readonly ok: false; readonly reason: "forbidden"; readonly message: string }
  | { readonly ok: false; readonly reason: "stale"; readonly message: string }
  | {
      readonly ok: false;
      readonly reason: "invalid";
      /** slugTaken and formTaken map to a field message (AC-5, AC-9). */
      readonly code: "slugTaken" | "formTaken" | "other";
      readonly message: string;
    }
  | { readonly ok: false; readonly reason: "error"; readonly message: string };

interface PostgrestLikeError {
  readonly code?: string;
  readonly message: string;
}

/** Maps a glossary RPC error (AC-11, AC-13). */
export function toGlossaryWriteFailure(error: PostgrestLikeError): GlossaryWriteFailure {
  const { code, message } = error;
  if (code === "42501") return { ok: false, reason: "forbidden", message };
  if (code === "P0001" && message === "term changed")
    return { ok: false, reason: "stale", message };
  if (code === "23505") {
    if (message.includes("glossary_terms_slug_key")) {
      return { ok: false, reason: "invalid", code: "slugTaken", message };
    }
    if (message.includes("glossary_term_forms_locale_form_key")) {
      return { ok: false, reason: "invalid", code: "formTaken", message };
    }
  }
  if (code === "22023" || code === "23505" || code === "23514") {
    return { ok: false, reason: "invalid", code: "other", message };
  }
  return { ok: false, reason: "error", message };
}

export type SaveAdminGlossaryTermResult =
  { readonly ok: true; readonly id: string; readonly updatedAt: string } | GlossaryWriteFailure;

const readString = (value: Json | undefined): string | null =>
  typeof value === "string" ? value : null;

const asObject = (value: Json): Readonly<Record<string, Json | undefined>> =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};

/**
 * Saves the whole term in one call (AC-6). `expectedUpdatedAt` is the
 * `updated_at` string exactly as read, never parsed to a Date (AC-11).
 */
export async function saveAdminGlossaryTerm(
  client: SupabaseClient<Database>,
  input: {
    readonly termId: string | null;
    readonly expectedUpdatedAt: string | null;
    readonly payload: Json;
  },
): Promise<SaveAdminGlossaryTermResult> {
  try {
    const { data, error } = await client.rpc("admin_save_glossary_term", {
      p_term: input.payload,
      ...(input.termId === null ? {} : { p_term_id: input.termId }),
      ...(input.expectedUpdatedAt === null
        ? {}
        : { p_expected_updated_at: input.expectedUpdatedAt }),
    });
    if (error) return toGlossaryWriteFailure(error);
    const body = asObject(data);
    const id = readString(body.id);
    const updatedAt = readString(body.updated_at);
    return id !== null && updatedAt !== null
      ? { ok: true, id, updatedAt }
      : { ok: false, reason: "error", message: "unexpected save response" };
  } catch (cause) {
    return { ok: false, reason: "error", message: errorMessage(cause) };
  }
}

export type SetAdminGlossaryTermLinkedResult =
  { readonly ok: true; readonly updatedAt: string } | GlossaryWriteFailure;

/** Hide or Show (AC-3), with the AC-11 stale check. */
export async function setAdminGlossaryTermLinked(
  client: SupabaseClient<Database>,
  input: { readonly termId: string; readonly linked: boolean; readonly expectedUpdatedAt: string },
): Promise<SetAdminGlossaryTermLinkedResult> {
  try {
    const { data, error } = await client.rpc("admin_set_glossary_term_linked", {
      p_term_id: input.termId,
      p_linked: input.linked,
      p_expected_updated_at: input.expectedUpdatedAt,
    });
    if (error) return toGlossaryWriteFailure(error);
    const updatedAt = readString(asObject(data).updated_at);
    return updatedAt !== null
      ? { ok: true, updatedAt }
      : { ok: false, reason: "error", message: "unexpected response" };
  } catch (cause) {
    return { ok: false, reason: "error", message: errorMessage(cause) };
  }
}

export type DeleteAdminGlossaryTermResult = { readonly ok: true } | GlossaryWriteFailure;

/** Delete term (AC-12). A term already gone counts as success. */
export async function deleteAdminGlossaryTerm(
  client: SupabaseClient<Database>,
  termId: string,
): Promise<DeleteAdminGlossaryTermResult> {
  try {
    const { error } = await client.rpc("admin_delete_glossary_term", { p_term_id: termId });
    return error ? toGlossaryWriteFailure(error) : { ok: true };
  } catch (cause) {
    return { ok: false, reason: "error", message: errorMessage(cause) };
  }
}

// Form check inputs (AC-9) ---------------------------------------------------------------

export interface GlossaryCheckInputs {
  /** Per requested locale, the live instructions written in it. */
  readonly textsByLocale: Readonly<Partial<Record<Locale, readonly string[]>>>;
  /** Per requested ja, ko, zh locale, recipe and ingredient names in it. */
  readonly namesByLocale: Readonly<Partial<Record<Locale, readonly string[]>>>;
  /** Per requested locale, every other linkable term as saved. */
  readonly otherTermsByLocale: Readonly<Partial<Record<Locale, readonly GlossaryTerm[]>>>;
}

export type GlossaryCheckInputsResult =
  ({ readonly ok: true } & GlossaryCheckInputs) | { readonly ok: false; readonly message: string };

const groupBy = <T>(
  rows: readonly T[],
  key: (row: T) => Locale,
  value: (row: T) => string,
): Partial<Record<Locale, string[]>> =>
  rows.reduce<Partial<Record<Locale, string[]>>>(
    (acc, row) => ({ ...acc, [key(row)]: [...(acc[key(row)] ?? []), value(row)] }),
    {},
  );

/**
 * Reads what the AC-9 checks match against, for the requested locales:
 * live recipes only (`deleted_at` and `merged_into_recipe_id` null), English
 * from `recipes.instructions`, other locales from non blank
 * `recipe_translations.instructions`. Every read pages past 1,000 rows.
 */
export async function fetchGlossaryCheckInputs(
  client: SupabaseClient<Database>,
  locales: readonly Locale[],
  termId: string | null,
): Promise<GlossaryCheckInputsResult> {
  const others = locales.filter((locale) => locale !== "en");
  const cjk = locales.filter((locale) => GLOSSARY_SUBSTRING_LOCALES.includes(locale));
  const [recipes, recipeTranslations, ingredientTranslations, terms, translations, forms] =
    await Promise.all([
      fetchAllRows((from, to) =>
        client
          .from("recipes")
          .select("id, instructions")
          .is("deleted_at", null)
          .is("merged_into_recipe_id", null)
          .order("id")
          .range(from, to),
      ),
      others.length === 0
        ? Promise.resolve({ ok: true as const, rows: [] })
        : fetchAllRows((from, to) =>
            client
              .from("recipe_translations")
              .select("recipe_id, locale, name, instructions")
              .in("locale", others)
              .order("recipe_id")
              .order("locale")
              .range(from, to),
          ),
      cjk.length === 0
        ? Promise.resolve({ ok: true as const, rows: [] })
        : fetchAllRows((from, to) =>
            client
              .from("ingredient_translations")
              .select("ingredient_id, locale, name")
              .in("locale", cjk)
              .order("ingredient_id")
              .order("locale")
              .range(from, to),
          ),
      fetchAllRows((from, to) =>
        client.from("glossary_terms").select("id, slug, link_in_text").order("id").range(from, to),
      ),
      fetchAllRows((from, to) =>
        client
          .from("glossary_term_translations")
          .select("term_id, locale, name, definition")
          .in("locale", [...locales])
          .order("term_id")
          .order("locale")
          .range(from, to),
      ),
      fetchAllRows((from, to) =>
        client
          .from("glossary_term_forms")
          .select("term_id, locale, form")
          .in("locale", [...locales])
          .order("id")
          .range(from, to),
      ),
    ]);
  const failed = [recipes, recipeTranslations, ingredientTranslations, terms, translations, forms]
    .map((result) => (result.ok ? null : result.message))
    .find((message) => message !== null);
  if (
    failed !== undefined ||
    !recipes.ok ||
    !recipeTranslations.ok ||
    !ingredientTranslations.ok ||
    !terms.ok ||
    !translations.ok ||
    !forms.ok
  ) {
    return { ok: false, message: failed ?? "read failed" };
  }

  const live = new Set(recipes.rows.map((row) => row.id));
  const liveTranslations = recipeTranslations.rows.filter(
    (row) => live.has(row.recipe_id) && isSupportedLocale(row.locale),
  );
  const textsByLocale: Partial<Record<Locale, readonly string[]>> = {
    ...(locales.includes("en")
      ? { en: recipes.rows.map((row) => row.instructions).filter((text) => text.trim() !== "") }
      : {}),
    ...groupBy(
      liveTranslations.filter((row) => (row.instructions ?? "").trim() !== ""),
      (row) => row.locale as Locale,
      (row) => row.instructions ?? "",
    ),
  };
  const namesByLocale = groupBy(
    [
      ...liveTranslations
        .filter((row) => cjk.includes(row.locale as Locale))
        .map((row) => ({ locale: row.locale as Locale, name: row.name })),
      ...ingredientTranslations.rows
        .filter((row) => isSupportedLocale(row.locale))
        .map((row) => ({ locale: row.locale as Locale, name: row.name })),
    ],
    (row) => row.locale,
    (row) => row.name,
  );

  const linkable = new Map(
    terms.rows
      .filter((row) => row.link_in_text && row.id !== termId)
      .map((row) => [row.id, row.slug]),
  );
  const otherTermsByLocale = Object.fromEntries(
    locales.map((locale) => [
      locale,
      translations.rows.flatMap((tr): GlossaryTerm[] => {
        const slug = linkable.get(tr.term_id);
        if (tr.locale !== locale || slug === undefined) return [];
        const termForms = forms.rows
          .filter((f) => f.term_id === tr.term_id && f.locale === locale)
          .map((f) => f.form);
        return termForms.length === 0
          ? []
          : [
              {
                slug,
                name: tr.name,
                definition: tr.definition,
                forms: termForms,
                learnArticle: null,
              },
            ];
      }),
    ]),
  ) as Partial<Record<Locale, readonly GlossaryTerm[]>>;

  return { ok: true, textsByLocale, namesByLocale, otherTermsByLocale };
}

// AI draft samples (AC-8) -------------------------------------------------------------------

export const GLOSSARY_DRAFT_SAMPLE_COUNT = 6;
export const GLOSSARY_DRAFT_SAMPLE_CHARS = 4000;

export interface GlossaryDraftSample {
  readonly recipeName: string;
  /** English plus every requested locale with non blank instructions, each cut to 4,000 characters. */
  readonly byLocale: Readonly<Partial<Record<Locale, string>>>;
}

/** The first 4,000 characters (code points) of a sample text. */
export const cutGlossarySample = (text: string): string =>
  [...text].slice(0, GLOSSARY_DRAFT_SAMPLE_CHARS).join("");

/**
 * The live recipes whose English instructions contain one of the English
 * forms (each matched alone), sorted by name then id, first 6, so the same
 * input always sends the same samples.
 */
export function pickGlossaryDraftRecipes<
  T extends { readonly id: string; readonly name: string; readonly instructions: string },
>(recipes: readonly T[], englishForms: readonly string[]): readonly T[] {
  if (englishForms.length === 0) return [];
  return [...recipes]
    .sort((a, b) =>
      a.name !== b.name ? (a.name < b.name ? -1 : 1) : a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    )
    .filter((recipe) => {
      const texts = toGlossaryCheckTexts([recipe.instructions]);
      return englishForms.some((form) => formOccurrenceCount(form, "en", texts) > 0);
    })
    .slice(0, GLOSSARY_DRAFT_SAMPLE_COUNT);
}

export type GlossaryDraftSamplesResult =
  | { readonly ok: true; readonly samples: readonly GlossaryDraftSample[] }
  | { readonly ok: false; readonly message: string };

/** Reads the AI draft samples: the picked recipes' instructions in English and each target locale. */
export async function fetchGlossaryDraftSamples(
  client: SupabaseClient<Database>,
  englishForms: readonly string[],
  locales: readonly Locale[],
): Promise<GlossaryDraftSamplesResult> {
  if (englishForms.length === 0) return { ok: true, samples: [] };
  const recipes = await fetchAllRows((from, to) =>
    client
      .from("recipes")
      .select("id, name, instructions")
      .is("deleted_at", null)
      .is("merged_into_recipe_id", null)
      .order("id")
      .range(from, to),
  );
  if (!recipes.ok) return { ok: false, message: recipes.message };
  const picked = pickGlossaryDraftRecipes(recipes.rows, englishForms);
  const targets = locales.filter((locale) => locale !== "en");
  if (picked.length === 0) return { ok: true, samples: [] };
  try {
    const { data, error } =
      targets.length === 0
        ? { data: [], error: null }
        : await client
            .from("recipe_translations")
            .select("recipe_id, locale, instructions")
            .in(
              "recipe_id",
              picked.map((recipe) => recipe.id),
            )
            .in("locale", targets);
    if (error) return { ok: false, message: error.message };
    const rows = data ?? [];
    return {
      ok: true,
      samples: picked.map((recipe) => ({
        recipeName: recipe.name,
        byLocale: {
          en: cutGlossarySample(recipe.instructions),
          ...Object.fromEntries(
            rows
              .filter(
                (row) =>
                  row.recipe_id === recipe.id &&
                  isSupportedLocale(row.locale) &&
                  (row.instructions ?? "").trim() !== "",
              )
              .map((row) => [row.locale, cutGlossarySample(row.instructions ?? "")]),
          ),
        },
      })),
    };
  } catch (cause) {
    return { ok: false, message: errorMessage(cause) };
  }
}
