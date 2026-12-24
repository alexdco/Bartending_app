"use client";

import { useId, useMemo, useReducer, useRef, useState, type KeyboardEvent } from "react";
import { useFormatter, useTranslations } from "next-intl";
import {
  EMPTY_GLOSSARY_DRAFT,
  EMPTY_GLOSSARY_LOCALE,
  GLOSSARY_DEFINITION_MAX,
  LOCALE_NATIVE_NAME,
  NON_DEFAULT_LOCALES,
  SUPPORTED_LOCALES,
  glossaryCharLength,
  glossaryDraftFromTerm,
  glossaryLocaleStatus,
  isGlossaryEnglishValid,
  isGlossaryLocaleBlank,
  suggestGlossarySlug,
  validateGlossaryTermDraft,
  type AdminGlossaryArticle,
  type AdminGlossaryTerm,
  type AdminGlossaryTermResult,
  type GlossaryIssue,
  type GlossaryIssueCode,
  type GlossaryLocaleDraft,
  type GlossaryTermDraft,
  type Locale,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Link, useRouter } from "@/i18n/navigation";
import { draftGlossaryTranslations } from "./glossary-actions";
import { useConfirmLeave, useLeaveGuard } from "./leave-guard";
import { useGlossaryFormChecks, type GlossaryLocaleCheckState } from "./use-glossary-form-checks";
import {
  useAdminGlossaryTerm,
  useAdminLearnArticleOptions,
  useDeleteGlossaryTerm,
  useGlossaryOtherForms,
  useReloadGlossaryTerm,
  useSaveGlossaryTerm,
} from "./use-admin-glossary";

// Spec 0088 AC-4 to AC-7, AC-11, AC-12, AC-15: one glossary term's editor.

type TextField = "name" | "definition";

interface EditorState {
  /** The term as loaded; null for a new term. */
  readonly base: AdminGlossaryTerm | null;
  /** The unchanged state the draft is compared with. */
  readonly baseDraft: GlossaryTermDraft;
  readonly draft: GlossaryTermDraft;
  /** New term: the slug stops following the English name once typed in. */
  readonly slugEdited: boolean;
  /** Locales ticked "Still correct" (AC-7). */
  readonly stillCorrect: ReadonlySet<Locale>;
  /** Locales filled by an AI draft since load, for the English they were drafted from (AC-7, AC-8). */
  readonly aiDrafted: ReadonlySet<Locale>;
  /** What the last AI draft replaced, for Undo AI draft (AC-8). */
  readonly undo: {
    readonly locales: Readonly<Partial<Record<Locale, GlossaryLocaleDraft>>>;
    readonly aiDrafted: ReadonlySet<Locale>;
  } | null;
}

type EditorAction =
  | { readonly type: "reset"; readonly term: AdminGlossaryTerm }
  | {
      readonly type: "text";
      readonly locale: Locale;
      readonly field: TextField;
      readonly value: string;
    }
  | { readonly type: "addForm"; readonly locale: Locale; readonly form: string }
  | { readonly type: "removeForm"; readonly locale: Locale; readonly index: number }
  | { readonly type: "linkInText"; readonly value: boolean }
  | { readonly type: "article"; readonly id: string | null }
  | { readonly type: "slug"; readonly value: string }
  | { readonly type: "stillCorrect"; readonly locale: Locale; readonly value: boolean }
  | {
      readonly type: "applyDraft";
      readonly locales: Readonly<Partial<Record<Locale, GlossaryLocaleDraft>>>;
    }
  | { readonly type: "undoDraft" };

const initialState = (term: AdminGlossaryTerm | null): EditorState => {
  const draft = term === null ? EMPTY_GLOSSARY_DRAFT : glossaryDraftFromTerm(term);
  return {
    base: term,
    baseDraft: draft,
    draft,
    slugEdited: false,
    stillCorrect: new Set(),
    aiDrafted: new Set(),
    undo: null,
  };
};

const withLocale = (
  draft: GlossaryTermDraft,
  locale: Locale,
  update: (entry: GlossaryLocaleDraft) => GlossaryLocaleDraft,
): GlossaryTermDraft => ({
  ...draft,
  locales: { ...draft.locales, [locale]: update(draft.locales[locale]) },
});

const toggled = (set: ReadonlySet<Locale>, locale: Locale, on: boolean): ReadonlySet<Locale> => {
  const next = new Set(set);
  if (on) next.add(locale);
  else next.delete(locale);
  return next;
};

function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "reset":
      return initialState(action.term);
    case "text": {
      const draft = withLocale(state.draft, action.locale, (entry) => ({
        ...entry,
        [action.field]: action.value,
      }));
      const followSlug =
        state.base === null &&
        !state.slugEdited &&
        action.locale === "en" &&
        action.field === "name";
      return {
        ...state,
        draft: followSlug ? { ...draft, slug: suggestGlossarySlug(action.value) } : draft,
        // A draft counts only for the English it was drafted from (AC-7).
        aiDrafted: action.locale === "en" ? new Set() : state.aiDrafted,
      };
    }
    case "addForm":
      return {
        ...state,
        draft: withLocale(state.draft, action.locale, (entry) =>
          entry.forms.includes(action.form)
            ? entry
            : { ...entry, forms: [...entry.forms, action.form] },
        ),
      };
    case "removeForm":
      return {
        ...state,
        draft: withLocale(state.draft, action.locale, (entry) => ({
          ...entry,
          forms: entry.forms.filter((_, i) => i !== action.index),
        })),
      };
    case "linkInText":
      return { ...state, draft: { ...state.draft, linkInText: action.value } };
    case "article":
      return { ...state, draft: { ...state.draft, learnArticleId: action.id } };
    case "slug":
      return { ...state, draft: { ...state.draft, slug: action.value }, slugEdited: true };
    case "stillCorrect":
      return { ...state, stillCorrect: toggled(state.stillCorrect, action.locale, action.value) };
    case "applyDraft": {
      const drafted = Object.keys(action.locales) as Locale[];
      return {
        ...state,
        draft: drafted.reduce(
          (draft, locale) =>
            withLocale(draft, locale, () => action.locales[locale] ?? EMPTY_GLOSSARY_LOCALE),
          state.draft,
        ),
        aiDrafted: new Set([...state.aiDrafted, ...drafted]),
        undo: {
          locales: Object.fromEntries(
            drafted.map((locale) => [locale, state.draft.locales[locale]]),
          ),
          aiDrafted: state.aiDrafted,
        },
      };
    }
    case "undoDraft": {
      if (state.undo === null) return state;
      const undo = state.undo;
      const restored = Object.keys(undo.locales) as Locale[];
      return {
        ...state,
        draft: restored.reduce(
          (draft, locale) =>
            withLocale(draft, locale, () => undo.locales[locale] ?? EMPTY_GLOSSARY_LOCALE),
          state.draft,
        ),
        aiDrafted: undo.aiDrafted,
        undo: null,
      };
    }
  }
}

const sameText = (a: GlossaryLocaleDraft, b: GlossaryLocaleDraft): boolean =>
  a.name.trim() === b.name.trim() && a.definition.trim() === b.definition.trim();

const isDirty = (state: EditorState): boolean =>
  JSON.stringify(state.draft) !== JSON.stringify(state.baseDraft) ||
  state.stillCorrect.size > 0 ||
  state.aiDrafted.size > 0;

/** What a non English locale shows under its heading (AC-7). */
type LocaleDisplay =
  "missing" | "removed" | "current" | "needsUpdate" | "willNeedUpdate" | "edited" | "aiDraft";

function localeDisplay(state: EditorState, locale: Locale): LocaleDisplay {
  const entry = state.draft.locales[locale];
  const stored = state.base?.translations[locale];
  if (isGlossaryLocaleBlank(entry)) return stored ? "removed" : "missing";
  if (state.aiDrafted.has(locale)) return "aiDraft";
  if (!stored || !sameText(entry, state.baseDraft.locales[locale])) return "edited";
  const status = glossaryLocaleStatus(stored, state.base?.translations.en?.contentHash ?? null);
  if (status === "needsUpdate") return "needsUpdate";
  return sameText(state.draft.locales.en, state.baseDraft.locales.en)
    ? "current"
    : "willNeedUpdate";
}

/** The locales the save marks current because they were drafted or ticked (AC-7). */
function markCurrentLocales(state: EditorState): readonly Locale[] {
  return NON_DEFAULT_LOCALES.filter((locale) => {
    const display = localeDisplay(state, locale);
    if (display === "aiDraft") return true;
    return (
      (display === "needsUpdate" || display === "willNeedUpdate") && state.stillCorrect.has(locale)
    );
  });
}

const ISSUE_KEYS = {
  slugRequired: "glossarySlugRequired",
  slugFormat: "glossarySlugFormat",
  nameRequired: "glossaryNameRequired",
  nameTooLong: "glossaryNameTooLong",
  definitionRequired: "glossaryDefinitionRequired",
  definitionTooLong: "glossaryDefinitionTooLong",
  formBad: "glossaryFormBad",
  formTooShort: "glossaryFormTooShort",
  formDuplicate: "glossaryFormDuplicate",
  formTakenByOther: "glossaryFormTakenByOther",
  neverLinks: "glossaryNeverLinks",
} as const satisfies Record<GlossaryIssueCode, string>;

/** Required field errors wait for the first Save, so a new form doesn't open covered in errors. */
const REQUIRED_CODES: ReadonlySet<GlossaryIssueCode> = new Set([
  "slugRequired",
  "nameRequired",
  "definitionRequired",
]);

/** The locales "Draft translations with AI" fills (AC-8). */
const DRAFT_TARGET_DISPLAYS: ReadonlySet<LocaleDisplay> = new Set([
  "missing",
  "removed",
  "needsUpdate",
  "willNeedUpdate",
]);

type DraftProblem = "forbidden" | "invalid" | "failed";

const DRAFT_PROBLEM_KEYS = {
  forbidden: "glossaryAiForbidden",
  invalid: "glossaryAiInvalid",
  failed: "glossaryAiFailed",
} as const satisfies Record<DraftProblem, string>;

type SaveProblem =
  | { readonly kind: "stale" }
  | { readonly kind: "slugTaken" }
  | { readonly kind: "formTaken" }
  | { readonly kind: "failed"; readonly message: string };

/** The edit page: loads the term (server read passed in) and keeps it for the editor. */
export function AdminGlossaryEditPage({
  id,
  initialData,
}: {
  id: string;
  initialData: AdminGlossaryTermResult;
}) {
  const t = useTranslations("admin");
  const query = useAdminGlossaryTerm(id, initialData);
  const result = query.data;

  if (!result.ok) {
    return (
      <div className="flex flex-col items-start gap-three">
        <Text variant="body" role="alert">
          {result.reason === "not_found" ? t("glossaryTermNotFound") : t("glossaryLoadFailed")}
        </Text>
        <Link href="/admin/glossary" className="text-body text-text underline underline-offset-4">
          {t("glossaryBackToList")}
        </Link>
      </div>
    );
  }
  return <AdminGlossaryEditor term={result.term} />;
}

/** The editor for an existing term (`term`) or a new one (`term` null, AC-5). */
export function AdminGlossaryEditor({ term }: { term: AdminGlossaryTerm | null }) {
  const t = useTranslations("admin");
  const format = useFormatter();
  const router = useRouter();
  const [state, dispatch] = useReducer(editorReducer, term, initialState);
  const [attempted, setAttempted] = useState(false);
  const [problem, setProblem] = useState<SaveProblem | null>(null);
  const [serverIssues, setServerIssues] = useState<readonly GlossaryIssue[]>([]);
  const [justSaved, setJustSaved] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const save = useSaveGlossaryTerm();
  const reload = useReloadGlossaryTerm(term?.id ?? "");
  const otherForms = useGlossaryOtherForms(state.base?.id ?? null);
  const formChecks = useGlossaryFormChecks(state.base?.id ?? null, state.draft);

  const dirty = isDirty(state);
  useLeaveGuard(dirty && !leaving, t("glossaryLeaveConfirm"));

  const validation = useMemo(
    () =>
      validateGlossaryTermDraft(
        state.base === null ? state.draft : { ...state.draft, slug: null },
        otherForms.data?.ok ? otherForms.data.forms : [],
      ),
    [state.draft, state.base, otherForms.data],
  );
  const shownErrors = useMemo(
    () => [
      ...validation.errors.filter((issue) => attempted || !REQUIRED_CODES.has(issue.code)),
      ...serverIssues.filter(
        (issue) => !validation.errors.some((own) => JSON.stringify(own) === JSON.stringify(issue)),
      ),
    ],
    [validation.errors, serverIssues, attempted],
  );
  const [drafting, setDrafting] = useState(false);
  const [draftProblem, setDraftProblem] = useState<DraftProblem | null>(null);
  const [noSamples, setNoSamples] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState<readonly Locale[] | null>(null);
  const confirmLeave = useConfirmLeave();
  const busy = save.isPending || drafting;
  const englishValid = isGlossaryEnglishValid(state.draft.locales.en);
  const draftTargets = NON_DEFAULT_LOCALES.filter((locale) =>
    DRAFT_TARGET_DISPLAYS.has(localeDisplay(state, locale)),
  );

  const runDraft = async (locales: readonly Locale[]) => {
    setConfirmReplace(null);
    setDraftProblem(null);
    setDrafting(true);
    try {
      const result = await draftGlossaryTranslations({
        slug: state.base?.slug ?? (state.draft.slug || null),
        english: state.draft.locales.en,
        locales,
      });
      if (result.ok) {
        dispatch({ type: "applyDraft", locales: result.locales });
        setNoSamples(result.sampleCount === 0);
        setJustSaved(false);
      } else {
        setDraftProblem(result.reason);
      }
    } catch {
      setDraftProblem("failed");
    } finally {
      setDrafting(false);
    }
  };

  // AC-8: asks first when any target already has text.
  const requestDraft = (locales: readonly Locale[]) => {
    if (locales.length === 0) return;
    const withText = locales.filter(
      (locale) => !isGlossaryLocaleBlank(state.draft.locales[locale]),
    );
    if (withText.length > 0) setConfirmReplace(locales);
    else void runDraft(locales);
  };

  const applyLoaded = (result: AdminGlossaryTermResult) => {
    if (result.ok) dispatch({ type: "reset", term: result.term });
  };

  const onSave = () => {
    setAttempted(true);
    setJustSaved(false);
    setProblem(null);
    setServerIssues([]);
    if (validation.errors.length > 0) return;
    save.mutate(
      {
        termId: state.base?.id ?? null,
        expectedUpdatedAt: state.base?.updatedAt ?? null,
        draft: state.draft,
        markCurrent: markCurrentLocales(state),
      },
      {
        onSuccess: async (result) => {
          if (result.ok) {
            if (state.base === null) {
              setLeaving(true);
              router.replace(`/admin/glossary/${result.id}`);
              return;
            }
            // AC-6: reload from the database and treat it as unchanged.
            applyLoaded(await reload());
            setAttempted(false);
            setJustSaved(true);
            return;
          }
          if (result.reason === "stale") setProblem({ kind: "stale" });
          else if (result.code === "slugTaken") setProblem({ kind: "slugTaken" });
          else if (result.code === "formTaken") setProblem({ kind: "formTaken" });
          else if (result.code === "validation") setServerIssues(result.issues ?? []);
          else setProblem({ kind: "failed", message: result.message });
        },
        onError: (error) => setProblem({ kind: "failed", message: error.message }),
      },
    );
  };

  const onReload = async () => {
    if (dirty && !window.confirm(t("glossaryLeaveConfirm"))) return;
    applyLoaded(await reload());
    setProblem(null);
    setServerIssues([]);
    setAttempted(false);
  };

  const issuesFor = (locale: Locale | null) =>
    shownErrors.filter((issue) => issue.locale === locale);

  return (
    <div className="flex flex-col gap-six">
      <Link
        href="/admin/glossary"
        onClick={(event) => {
          if (!confirmLeave()) event.preventDefault();
        }}
        className="self-start text-body-small text-text-muted underline underline-offset-4"
      >
        {t("glossaryBackToList")}
      </Link>

      <section className="flex flex-col gap-four rounded-large border border-border bg-surface-selected p-four">
        {state.base === null ? (
          <SlugField
            value={state.draft.slug ?? ""}
            onChange={(value) => dispatch({ type: "slug", value })}
            issues={issuesFor(null)}
            taken={problem?.kind === "slugTaken"}
          />
        ) : (
          <div className="flex flex-col gap-one">
            <Text variant="label" muted>
              {t("glossarySlug")}
            </Text>
            <Text variant="heading" as="h2">
              {state.base.slug}
            </Text>
          </div>
        )}

        <label className="flex items-center gap-two text-body text-text">
          <input
            type="checkbox"
            checked={state.draft.linkInText}
            onChange={(event) => dispatch({ type: "linkInText", value: event.target.checked })}
          />
          {t("glossaryLinkInText")}
        </label>

        <ArticlePicker
          value={state.draft.learnArticleId}
          onChange={(id) => dispatch({ type: "article", id })}
        />

        {state.base !== null && (
          <dl className="grid grid-cols-1 gap-three sm:grid-cols-2">
            <div className="flex flex-col gap-one">
              <dt className="text-label text-text-muted">{t("glossaryCreated")}</dt>
              <dd className="text-body text-text">
                {format.dateTime(new Date(state.base.createdAt), { dateStyle: "medium" })}
              </dd>
            </div>
            <div className="flex flex-col gap-one">
              <dt className="text-label text-text-muted">{t("glossaryUpdated")}</dt>
              <dd className="text-body text-text">
                {format.dateTime(new Date(state.base.updatedAt), {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </dd>
            </div>
          </dl>
        )}
      </section>

      <section
        aria-labelledby="glossary-ai-heading"
        className="flex flex-col gap-three rounded-large border border-border p-four"
      >
        <Text variant="subheading" as="h2" id="glossary-ai-heading">
          {t("glossaryAiHeading")}
        </Text>
        <Text variant="bodySmall" muted>
          {englishValid ? t("glossaryAiHint") : t("glossaryAiNeedsEnglish")}
        </Text>
        <div className="flex flex-wrap items-center gap-two">
          <Button
            variant="secondary"
            disabled={busy || !englishValid || draftTargets.length === 0}
            onClick={() => requestDraft(draftTargets)}
          >
            {drafting ? t("glossaryAiDrafting") : t("glossaryAiDraft")}
          </Button>
          {state.undo !== null && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => dispatch({ type: "undoDraft" })}
            >
              {t("glossaryAiUndo")}
            </Button>
          )}
        </div>
        {draftTargets.length === 0 && englishValid && (
          <Text variant="bodySmall" muted>
            {t("glossaryAiNothingToDraft")}
          </Text>
        )}
        {confirmReplace !== null && (
          <div
            role="alertdialog"
            aria-labelledby="glossary-confirm-replace"
            className="flex flex-col gap-two rounded-medium border border-danger p-three"
          >
            <Text variant="bodySmall" id="glossary-confirm-replace">
              {t("glossaryAiConfirmReplace", {
                count: confirmReplace.filter(
                  (locale) => !isGlossaryLocaleBlank(state.draft.locales[locale]),
                ).length,
              })}
            </Text>
            <div className="flex gap-two">
              <Button variant="secondary" onClick={() => void runDraft(confirmReplace)}>
                {t("glossaryAiReplace")}
              </Button>
              {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the user just pressed the button that opened this confirm, so focus moves to its safe choice. */}
              <Button variant="secondary" onClick={() => setConfirmReplace(null)} autoFocus>
                {t("glossaryCancel")}
              </Button>
            </div>
          </div>
        )}
        <div aria-live="polite">
          {drafting && <Spinner label={t("glossaryAiDrafting")} />}
          {noSamples && state.aiDrafted.size > 0 && (
            <Text variant="bodySmall" className="text-danger">
              {t("glossaryAiNoSamples")}
            </Text>
          )}
        </div>
        {draftProblem !== null && (
          <p role="alert" className="text-body-small text-danger">
            {t(DRAFT_PROBLEM_KEYS[draftProblem])}
          </p>
        )}
      </section>

      {SUPPORTED_LOCALES.map((locale) => (
        <LocaleSection
          key={locale}
          locale={locale}
          entry={state.draft.locales[locale]}
          display={locale === "en" ? null : localeDisplay(state, locale)}
          stillCorrect={state.stillCorrect.has(locale)}
          errors={issuesFor(locale)}
          warnings={validation.warnings.filter((issue) => issue.locale === locale)}
          onText={(field, value) => dispatch({ type: "text", locale, field, value })}
          onAddForm={(form) => dispatch({ type: "addForm", locale, form })}
          onRemoveForm={(index) => dispatch({ type: "removeForm", locale, index })}
          onStillCorrect={(value) => dispatch({ type: "stillCorrect", locale, value })}
          check={formChecks[locale]}
          onRedraft={
            locale !== "en" && !draftTargets.includes(locale) && englishValid && !busy
              ? () => requestDraft([locale])
              : null
          }
        />
      ))}

      <div className="sticky bottom-0 z-10 flex flex-col gap-three rounded-large border border-border bg-surface p-four shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-three">
          <p role="status" className="text-body-small text-text-muted">
            {busy
              ? t("glossarySaving")
              : problem !== null
                ? null
                : attempted && validation.errors.length > 0
                  ? t("glossaryFixProblems")
                  : dirty
                    ? t("glossaryUnsaved")
                    : justSaved
                      ? t("glossarySaved")
                      : null}
          </p>
          <div className="flex flex-wrap items-center gap-two">
            {state.base !== null && (
              <DeleteTerm
                term={state.base}
                disabled={busy}
                onDeleted={() => {
                  setLeaving(true);
                  router.push("/admin/glossary");
                }}
              />
            )}
            <Button onClick={onSave} disabled={busy || (!dirty && state.base !== null)}>
              {t("glossarySave")}
            </Button>
          </div>
        </div>
        {problem?.kind === "stale" && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-three text-body-small text-danger"
          >
            <span>{t("glossaryStale")}</span>
            <Button variant="secondary" onClick={() => void onReload()}>
              {t("glossaryReload")}
            </Button>
          </div>
        )}
        {problem?.kind === "formTaken" && (
          <p role="alert" className="text-body-small text-danger">
            {t("glossaryFormTakenOnSave")}
          </p>
        )}
        {problem?.kind === "failed" && (
          <p role="alert" className="text-body-small text-danger">
            {t("glossarySaveFailed", { message: problem.message })}
          </p>
        )}
      </div>
    </div>
  );
}

function IssueList({ id, issues }: { id: string; issues: readonly GlossaryIssue[] }) {
  const t = useTranslations("admin");
  if (issues.length === 0) return null;
  return (
    <ul id={id} className="flex flex-col gap-one">
      {issues.map((issue) => (
        <li
          key={`${issue.code}-${issue.form ?? ""}`}
          className={`text-body-small ${issue.code === "neverLinks" ? "text-text-muted" : "text-danger"}`}
        >
          {t(ISSUE_KEYS[issue.code], { form: issue.form ?? "", other: issue.other ?? "" })}
        </li>
      ))}
    </ul>
  );
}

function SlugField({
  value,
  onChange,
  issues,
  taken,
}: {
  value: string;
  onChange: (value: string) => void;
  issues: readonly GlossaryIssue[];
  taken: boolean;
}) {
  const t = useTranslations("admin");
  const id = useId();
  const hasProblem = issues.length > 0 || taken;
  return (
    <div className="flex flex-col gap-one">
      <label htmlFor={`${id}-slug`} className="text-label font-medium text-text">
        {t("glossarySlug")}
      </label>
      <input
        id={`${id}-slug`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={hasProblem}
        aria-describedby={`${id}-hint ${id}-issues`}
        className="w-full max-w-lg rounded-small border border-border bg-surface px-three py-two font-mono text-body text-text"
      />
      <span id={`${id}-hint`} className="text-body-small text-text-muted">
        {t("glossarySlugHint")}
      </span>
      <IssueList id={`${id}-issues`} issues={issues} />
      {taken && <span className="text-body-small text-danger">{t("glossarySlugTaken")}</span>}
    </div>
  );
}

const DISPLAY_KEYS = {
  missing: "glossaryStatusMissing",
  removed: "glossaryStatusRemoved",
  current: "glossaryStatusCurrent",
  needsUpdate: "glossaryStatusNeedsUpdate",
  willNeedUpdate: "glossaryStatusWillNeedUpdate",
  edited: "glossaryStatusEdited",
  aiDraft: "glossaryStatusAiDraft",
} as const satisfies Record<LocaleDisplay, string>;

function LocaleSection({
  locale,
  entry,
  display,
  stillCorrect,
  errors,
  warnings,
  onText,
  onAddForm,
  onRemoveForm,
  onStillCorrect,
  check,
  onRedraft,
}: {
  locale: Locale;
  entry: GlossaryLocaleDraft;
  /** Null for English. */
  display: LocaleDisplay | null;
  stillCorrect: boolean;
  errors: readonly GlossaryIssue[];
  warnings: readonly GlossaryIssue[];
  onText: (field: TextField, value: string) => void;
  onAddForm: (form: string) => void;
  onRemoveForm: (index: number) => void;
  onStillCorrect: (value: boolean) => void;
  check: GlossaryLocaleCheckState | undefined;
  onRedraft: (() => void) | null;
}) {
  const t = useTranslations("admin");
  const id = useId();
  const nameErrors = errors.filter((issue) => issue.field === "name");
  const definitionErrors = errors.filter((issue) => issue.field === "definition");
  const formErrors = errors.filter((issue) => issue.field === "form");
  const definitionLength = glossaryCharLength(entry.definition.trim());
  const showStillCorrect = display === "needsUpdate" || display === "willNeedUpdate";

  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="flex flex-col gap-three rounded-large border border-border p-four"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-two">
        <Text variant="subheading" as="h2" id={`${id}-heading`}>
          {LOCALE_NATIVE_NAME[locale]}
        </Text>
        {display !== null && (
          <span
            className={`inline-flex items-center rounded-full border px-two py-one text-label ${
              display === "needsUpdate" || display === "willNeedUpdate" || display === "aiDraft"
                ? "border-danger text-danger"
                : "border-border text-text-muted"
            }`}
          >
            {t(DISPLAY_KEYS[display])}
          </span>
        )}
        {onRedraft !== null && (
          <button
            type="button"
            onClick={onRedraft}
            className="text-body-small text-text underline underline-offset-4"
          >
            {t("glossaryAiRedraft")}
          </button>
        )}
      </div>

      {showStillCorrect && (
        <label className="flex items-center gap-two text-body-small text-text">
          <input
            type="checkbox"
            checked={stillCorrect}
            onChange={(event) => onStillCorrect(event.target.checked)}
          />
          {t("glossaryStillCorrect")}
        </label>
      )}

      <div className="flex flex-col gap-one">
        <label htmlFor={`${id}-name`} className="text-label font-medium text-text">
          {t("glossaryName")}
        </label>
        <input
          id={`${id}-name`}
          lang={locale}
          value={entry.name}
          onChange={(event) => onText("name", event.target.value)}
          aria-invalid={nameErrors.length > 0}
          aria-describedby={`${id}-name-issues`}
          className="w-full max-w-lg rounded-small border border-border bg-surface px-three py-two text-body text-text"
        />
        <IssueList id={`${id}-name-issues`} issues={nameErrors} />
      </div>

      <div className="flex flex-col gap-one">
        <div className="flex items-baseline justify-between gap-two">
          <label
            htmlFor={`${id}-definition`}

            className="text-label font-medium text-text"
          >
            {t("glossaryDefinition")}
          </label>
          <span
            id={`${id}-definition-count`}
            className={`text-label ${definitionLength > GLOSSARY_DEFINITION_MAX ? "text-danger" : "text-text-muted"}`}
          >
            {`${definitionLength}/${GLOSSARY_DEFINITION_MAX}`}
          </span>
        </div>
        <textarea
          id={`${id}-definition`}
          lang={locale}
          value={entry.definition}
          rows={3}
          onChange={(event) => onText("definition", event.target.value)}
          aria-invalid={definitionErrors.length > 0}
          aria-describedby={`${id}-definition-count ${id}-definition-issues`}
          className="w-full rounded-small border border-border bg-surface px-three py-two text-body text-text"
        />
        <IssueList id={`${id}-definition-issues`} issues={definitionErrors} />
      </div>

      <FormsEditor
        locale={locale}
        check={check}
        forms={entry.forms}
        errors={formErrors}
        onAdd={onAddForm}
        onRemove={onRemoveForm}
      />

      <IssueList id={`${id}-warnings`} issues={warnings} />
    </section>
  );
}

function FormsEditor({
  locale,
  check,
  forms,
  errors,
  onAdd,
  onRemove,
}: {
  locale: Locale;
  check: GlossaryLocaleCheckState | undefined;
  forms: readonly string[];
  errors: readonly GlossaryIssue[];
  onAdd: (form: string) => void;
  onRemove: (index: number) => void;
}) {
  const t = useTranslations("admin");
  const id = useId();
  const [value, setValue] = useState("");

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter while composing (Japanese, Korean, Chinese input) confirms the composition only.
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    const form = value.trim();
    if (form === "") return;
    onAdd(form);
    setValue("");
  };

  return (
    <div className="flex flex-col gap-two">
      <label htmlFor={`${id}-input`} className="text-label font-medium text-text">
        {t("glossaryForms")}
      </label>
      {forms.length > 0 && (
        <ul className="flex flex-wrap gap-two">
          {forms.map((form, index) => {
            const formErrors = errors.filter((issue) => issue.form === form);
            const result =
              check?.status === "ok"
                ? check.result.forms.find((entry) => entry.form === form)
                : undefined;
            return (
              <li
                key={`${form}-${index}`}
                className={`flex flex-col gap-one rounded-medium border px-two py-one ${
                  formErrors.length > 0 ? "border-danger" : "border-border"
                }`}
              >
                <span className="flex items-center gap-two">
                  <span lang={locale} className="text-body text-text">
                    {form}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemove(index)}
                    aria-label={t("glossaryRemoveForm", { form })}
                    className="text-body text-text-muted hover:text-text"
                  >
                    ×
                  </button>
                </span>
                {result !== undefined && (
                  <span
                    className={`text-label ${result.count === 0 ? "text-danger" : "text-text-muted"}`}
                  >
                    {result.count === 0
                      ? t("glossaryMatchesNothing")
                      : t("glossaryInRecipes", { count: result.count })}
                  </span>
                )}
                {result !== undefined && result.insideLonger.length > 0 && (
                  <span className="text-label text-danger">
                    {t("glossaryInsideLonger", { words: result.insideLonger.join(", ") })}
                  </span>
                )}
                <IssueList id={`${id}-form-${index}`} issues={formErrors} />
              </li>
            );
          })}
        </ul>
      )}
      <input
        id={`${id}-input`}
        lang={locale}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={onKeyDown}
        aria-describedby={`${id}-hint`}
        className="w-full max-w-sm rounded-small border border-border bg-surface px-three py-two text-body text-text"
      />
      <span id={`${id}-hint`} className="text-body-small text-text-muted">
        {t("glossaryFormsHint")}
      </span>
      <p aria-live="polite" className="text-body-small text-text">
        {forms.length === 0
          ? null
          : check === undefined || check.status === "loading"
            ? t("glossaryCheckingForms")
            : check.status === "failed"
              ? t("glossaryCheckFailed")
              : check.result.linksIn === null
                ? t("glossaryNeverLinksSummary")
                : t("glossaryLinksIn", { count: check.result.linksIn })}
      </p>
    </div>
  );
}

const MAX_OPTIONS = 50;

const ARTICLE_STATUS_KEYS = {
  draft: "glossaryArticleDraft",
  published: "glossaryArticlePublished",
  archived: "glossaryArticleArchived",
} as const satisfies Record<AdminGlossaryArticle["status"], string>;

/** Type ahead over every Learn article plus None (AC-4), a WAI-ARIA combobox. */
function ArticlePicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const t = useTranslations("admin");
  const articles = useAdminLearnArticleOptions();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const listId = `${id}-list`;

  const all = useMemo(() => (articles.data?.ok ? articles.data.articles : []), [articles.data]);
  const selected = all.find((article) => article.id === value) ?? null;

  const options = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = all
      .filter((article) => needle === "" || article.title.toLowerCase().includes(needle))
      .slice(0, MAX_OPTIONS);
    return [null, ...matches];
  }, [all, query]);

  const pick = (index: number) => {
    const option = options[index];
    if (option === undefined) return;
    onChange(option?.id ?? null);
    setQuery("");
    setOpen(false);
    inputRef.current?.blur();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((current) => Math.min(current + 1, options.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current) => Math.max(current - 1, 0));
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      pick(active);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  const failed = articles.data !== undefined && !articles.data.ok;

  return (
    <div className="relative flex flex-col gap-one">
      <label htmlFor={`${id}-input`} className="text-label font-medium text-text">
        {t("glossaryReadMore")}
      </label>
      <Text variant="bodySmall" id={`${id}-current`}>
        {value === null
          ? t("glossaryReadMoreNone")
          : selected === null
            ? articles.isPending
              ? "…"
              : t("glossaryReadMoreUnknown")
            : `${selected.title} · ${t(ARTICLE_STATUS_KEYS[selected.status])}`}
      </Text>
      {selected !== null && selected.status !== "published" && (
        <Text variant="bodySmall" muted>
          {t("glossaryReadMoreNotPublished")}
        </Text>
      )}
      <input
        ref={inputRef}
        id={`${id}-input`}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-describedby={`${id}-current`}
        aria-activedescendant={open ? `${id}-opt-${active}` : undefined}
        placeholder={t("glossaryReadMorePlaceholder")}
        value={query}
        disabled={articles.isPending || failed}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className="w-full max-w-lg rounded-small border border-border bg-surface px-three py-two text-body text-text placeholder:text-text-muted"
      />
      {failed && (
        <span role="alert" className="text-body-small text-danger">
          {t("glossaryReadMoreLoadFailed")}
        </span>
      )}
      <ul
        id={listId}
        role="listbox"
        hidden={!open}
        className="absolute left-0 right-0 top-full z-20 mt-one max-h-80 max-w-lg overflow-y-auto rounded-medium border border-border bg-surface p-one shadow-lg"
      >
        {options.map((article, index) => (
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- keyboard picks go through the combobox input (aria-activedescendant), the WAI-ARIA combobox pattern.
          <li
            key={article?.id ?? "none"}
            id={`${id}-opt-${index}`}
            role="option"
            aria-selected={index === active}
            // Keep focus in the input so blur doesn't close the list first.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => pick(index)}
            onMouseEnter={() => setActive(index)}
            className={`flex cursor-pointer items-center justify-between gap-three rounded-small px-three py-two text-body text-text ${
              index === active ? "bg-surface-selected" : ""
            }`}
          >
            {article === null ? (
              <span>{t("glossaryReadMoreNone")}</span>
            ) : (
              <>
                <span>{article.title}</span>
                <span className="flex items-center gap-two text-label text-text-muted">
                  <span>{article.category}</span>
                  <span>{t(ARTICLE_STATUS_KEYS[article.status])}</span>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function DeleteTerm({
  term,
  disabled,
  onDeleted,
}: {
  term: AdminGlossaryTerm;
  disabled: boolean;
  onDeleted: () => void;
}) {
  const t = useTranslations("admin");
  const remove = useDeleteGlossaryTerm();
  const [confirming, setConfirming] = useState(false);
  const name = term.translations.en?.name ?? term.slug;
  const failed = remove.data && !remove.data.ok ? remove.data.message : null;

  if (confirming) {
    return (
      <div
        role="alertdialog"
        aria-labelledby="glossary-confirm-delete"
        className="flex max-w-md flex-col gap-two"
      >
        <Text variant="bodySmall" id="glossary-confirm-delete">
          {t("glossaryConfirmDelete", { name })}
        </Text>
        <div className="flex gap-two">
          <Button
            variant="secondary"
            disabled={remove.isPending}
            onClick={() =>
              remove.mutate(term.id, {
                onSuccess: (result) => {
                  if (result.ok) onDeleted();
                  else setConfirming(false);
                },
                onError: () => setConfirming(false),
              })
            }
          >
            {t("glossaryDelete")}
          </Button>
          {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the user just pressed the button that opened this confirm, so focus moves to its safe choice. */}
          <Button variant="secondary" onClick={() => setConfirming(false)} autoFocus>
            {t("glossaryCancel")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-one">
      <Button variant="secondary" disabled={disabled} onClick={() => setConfirming(true)}>
        {t("glossaryDelete")}
      </Button>
      {failed !== null && (
        <span role="alert" className="text-body-small text-danger">
          {t("glossaryDeleteFailed", { message: failed })}
        </span>
      )}
    </div>
  );
}
