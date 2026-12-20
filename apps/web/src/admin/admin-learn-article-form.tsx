"use client";

// The new and edit form for a Learn article (spec 0069 AC-2 to AC-5, AC-10,
// AC-12, AC-13). State lives here, keyed by article id by the page, and only
// resets from a save's returned values, so the router refresh a server action
// triggers doesn't wipe it.

import { useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import {
  countWords,
  isValidLearnDraftTopic,
  isValidLearnTitle,
  LEARN_ARTICLE_STATUSES,
  LEARN_CATEGORIES,
  LEARN_DRAFT_TOPIC_MAX_CHARS,
  LEARN_TITLE_MAX_CHARS,
  LEARN_TITLE_MIN_CHARS,
  LEARN_TYPICAL_WORDS,
  validateLearnArticleInput,
  type AdminLearnArticle,
  type AdminLearnArticleError,
  type LearnArticleFieldErrors,
  type LearnArticleFormValues,
  type LearnArticleStatus,
  type LearnCategory,
} from "@bartendingapp/shared";
import { useRouter } from "@/i18n/navigation";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Text } from "@/components/text";
import { LearnArticleBody } from "@/learn/learn-article-body";
import { draftLearnArticle } from "./draft-learn-article";
import { saveLearnArticle } from "./learn-article-actions";
import { useConfirmLeave, useLeaveGuard } from "./leave-guard";
import { ADMIN_LEARN_ARTICLES_QUERY_KEY } from "./use-admin-learn-articles";

interface FormValues extends LearnArticleFormValues {
  readonly category: LearnCategory;
  readonly status: LearnArticleStatus;
}

const EMPTY_VALUES: FormValues = {
  title: "",
  category: "tools",
  summary: "",
  bodyMarkdown: "",
  status: "draft",
};

const valuesOf = (article: AdminLearnArticle): FormValues => ({
  title: article.title,
  category: article.category,
  summary: article.summary,
  bodyMarkdown: article.bodyMarkdown,
  status: article.status,
});

const sameValues = (a: FormValues, b: FormValues): boolean =>
  a.title === b.title &&
  a.category === b.category &&
  a.summary === b.summary &&
  a.bodyMarkdown === b.bodyMarkdown &&
  a.status === b.status;

const statusKey = {
  draft: "articleStatusDraft",
  published: "articleStatusPublished",
  archived: "articleStatusArchived",
} as const;

const fieldClass = (hasError: boolean) =>
  `rounded-small border bg-surface-control px-three py-two text-body text-text placeholder:text-text-muted ${
    hasError ? "border-danger" : "border-border"
  }`;

export function AdminLearnArticleForm({ article }: { article: AdminLearnArticle | null }) {
  const t = useTranslations("admin");
  const tCategory = useTranslations("learn.categories");
  const locale = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const confirmLeave = useConfirmLeave();

  const [values, setValues] = useState<FormValues>(article ? valuesOf(article) : EMPTY_VALUES);
  const [baseline, setBaseline] = useState<FormValues>(article ? valuesOf(article) : EMPTY_VALUES);
  const [updatedAt, setUpdatedAt] = useState<string | null>(article?.updatedAt ?? null);
  const [publishedAt, setPublishedAt] = useState<string | null>(article?.publishedAt ?? null);
  const [sourceTopic, setSourceTopic] = useState<string | undefined>(undefined);
  // The stored source_topic shown in the metadata panel; follows each save.
  const [savedSourceTopic, setSavedSourceTopic] = useState<string | null>(
    article?.sourceTopic ?? null,
  );
  const [topic, setTopic] = useState(article?.sourceTopic ?? "");
  const [fieldErrors, setFieldErrors] = useState<LearnArticleFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState(false);
  const [bodyTab, setBodyTab] = useState<"write" | "preview">("write");

  const dirty = !sameValues(values, baseline) || sourceTopic !== undefined;
  useLeaveGuard(dirty, t("articleConfirmLeave"));

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
    setSavedNotice(false);
  };

  const errorText = (field: keyof LearnArticleFieldErrors): string | undefined => {
    const issue = fieldErrors[field];
    if (!issue) return undefined;
    if (field === "title")
      return t("articleTitleError", { min: LEARN_TITLE_MIN_CHARS, max: LEARN_TITLE_MAX_CHARS });
    if (field === "summary")
      return issue === "markdown"
        ? t("articleSummaryMarkdownError")
        : t("articleSummaryLengthError");
    if (field === "bodyMarkdown") return t("articleBodyError");
    return t("articleFieldInvalid");
  };

  const messageFor = (error: AdminLearnArticleError): string => {
    switch (error.reason) {
      case "stale":
        return t("articleStale");
      case "forbidden":
        return t("articleForbidden");
      default:
        return t("articleSaveFailed");
    }
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    setSavedNotice(false);

    const validated = validateLearnArticleInput(values);
    if (validated.error) {
      setFieldErrors(validated.error.fieldErrors);
      return;
    }
    setFieldErrors({});

    // AC-5: the first publish asks first; Cancel saves nothing.
    if (
      validated.data.status === "published" &&
      publishedAt === null &&
      !window.confirm(t("articleConfirmFactCheck"))
    ) {
      return;
    }

    setSaving(true);
    try {
      const result = await saveLearnArticle({
        ...validated.data,
        ...(article && updatedAt ? { id: article.id, expectedUpdatedAt: updatedAt } : {}),
        ...(sourceTopic === undefined ? {} : { sourceTopic }),
      });

      if (result.error) {
        if (result.error.reason === "invalid") {
          setFieldErrors(result.error.fieldErrors);
        } else {
          setFormError(messageFor(result.error));
        }
        return;
      }

      await queryClient.invalidateQueries({ queryKey: ADMIN_LEARN_ARTICLES_QUERY_KEY });
      const saved: FormValues = { ...values, ...validated.data };
      setValues(saved);
      setBaseline(saved);
      if (sourceTopic !== undefined) setSavedSourceTopic(sourceTopic);
      setSourceTopic(undefined);
      setUpdatedAt(result.data.updatedAt);
      setPublishedAt(result.data.publishedAt);

      if (!article) {
        router.replace(`/admin/articles/${result.data.id}/edit`);
        return;
      }
      setSavedNotice(true);
    } catch {
      setFormError(t("articleSaveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const canDraft =
    isValidLearnTitle(values.title) && isValidLearnDraftTopic(topic) && !drafting && !saving;

  const onDraft = async () => {
    if (!canDraft) return;
    if (
      (values.bodyMarkdown.trim() || values.summary.trim()) &&
      !window.confirm(t("articleDraftReplace"))
    ) {
      return;
    }
    setDrafting(true);
    setDraftError(false);
    const result = await draftLearnArticle({
      title: values.title.trim(),
      category: values.category,
      topic: topic.trim(),
    });
    setDrafting(false);

    if (result.error) {
      setDraftError(true);
      return;
    }
    setValues((current) => ({
      ...current,
      bodyMarkdown: result.data.bodyMarkdown,
      summary: result.data.summary,
    }));
    setSourceTopic(topic.trim());
    setSavedNotice(false);
  };

  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const formatDate = (value: string | null) =>
    value ? dateTime.format(new Date(value)) : t("articleNotPublished");
  const words = countWords(values.bodyMarkdown);

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-four">
      <BackButton fallbackHref="/admin/articles" onBeforeBack={confirmLeave} />

      <Input
        label={t("articleTitle")}
        value={values.title}
        onChange={(event) => set("title", event.target.value)}
        error={errorText("title")}
        maxLength={LEARN_TITLE_MAX_CHARS + 20}
        required
      />

      <div className="flex flex-wrap gap-four">
        <div className="flex flex-col gap-one">
          <label htmlFor="articleCategory" className="text-label font-medium text-text">
            {t("articleCategory")}
          </label>
          <select
            id="articleCategory"
            value={values.category}
            onChange={(event) => set("category", event.target.value as LearnCategory)}
            className={fieldClass(Boolean(fieldErrors.category))}
          >
            {LEARN_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {tCategory(category)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-one">
          <label htmlFor="articleStatus" className="text-label font-medium text-text">
            {t("articleStatus")}
          </label>
          <select
            id="articleStatus"
            value={values.status}
            onChange={(event) => set("status", event.target.value as LearnArticleStatus)}
            className={fieldClass(Boolean(fieldErrors.status))}
          >
            {LEARN_ARTICLE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(statusKey[status])}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-col gap-one">
        <label htmlFor="articleSummary" className="text-label font-medium text-text">
          {t("articleSummary")}
        </label>
        <textarea
          id="articleSummary"
          value={values.summary}
          onChange={(event) => set("summary", event.target.value)}
          rows={2}
          aria-invalid={fieldErrors.summary ? true : undefined}
          aria-describedby="articleSummaryHint"
          className={fieldClass(Boolean(fieldErrors.summary))}
        />
        <Text variant="bodySmall" muted id="articleSummaryHint">
          {t("articleSummaryHint", { count: [...values.summary.trim()].length })}
        </Text>
        {errorText("summary") && (
          <span role="alert" className="text-body-small text-danger">
            {errorText("summary")}
          </span>
        )}
      </div>

      <section
        aria-labelledby="articleDraftHeading"
        className="flex flex-col gap-two rounded-medium border border-border p-four"
      >
        <Text variant="label" as="h2" id="articleDraftHeading">
          {t("articleDraftWithAi")}
        </Text>
        <div className="flex flex-col gap-one">
          <label htmlFor="articleDraftTopic" className="text-label font-medium text-text">
            {t("articleDraftTopic")}
          </label>
          <textarea
            id="articleDraftTopic"
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
            rows={2}
            maxLength={LEARN_DRAFT_TOPIC_MAX_CHARS + 50}
            aria-describedby="articleDraftTopicHint"
            className={fieldClass(false)}
          />
          <Text variant="bodySmall" muted id="articleDraftTopicHint">
            {t("articleDraftTopicHint")}
          </Text>
        </div>
        <div className="flex flex-wrap items-center gap-three">
          <Button
            type="button"
            variant="secondary"
            onClick={onDraft}
            disabled={!canDraft}
            aria-busy={drafting}
          >
            {drafting ? t("articleDrafting") : t("articleDraftWithAi")}
          </Button>
          {draftError && (
            <span role="alert" className="text-body-small text-danger">
              {t("articleDraftFailed")}
            </span>
          )}
        </div>
      </section>

      <div className="flex flex-col gap-two">
        <div className="flex items-center justify-between gap-three">
          <label htmlFor="articleBody" className="text-label font-medium text-text">
            {t("articleBody")}
          </label>
          <div role="tablist" aria-label={t("articleBody")} className="flex gap-one md:hidden">
            {(["write", "preview"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={bodyTab === tab}
                onClick={() => setBodyTab(tab)}
                className={`rounded-full px-three py-one text-label ${
                  bodyTab === tab
                    ? "bg-accent text-accent-text"
                    : "text-text hover:bg-surface-selected"
                }`}
              >
                {tab === "write" ? t("articleWriteTab") : t("articlePreviewTab")}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-four md:grid-cols-2">
          <div className={`${bodyTab === "preview" ? "hidden md:flex" : "flex"} flex-col gap-one`}>
            <textarea
              id="articleBody"
              value={values.bodyMarkdown}
              onChange={(event) => set("bodyMarkdown", event.target.value)}
              rows={24}
              aria-invalid={fieldErrors.bodyMarkdown ? true : undefined}
              aria-describedby="articleBodyHint"
              className={`${fieldClass(Boolean(fieldErrors.bodyMarkdown))} font-mono`}
            />
            <Text variant="bodySmall" muted id="articleBodyHint">
              {t("articleWordCount", {
                count: words,
                min: LEARN_TYPICAL_WORDS.min,
                max: LEARN_TYPICAL_WORDS.max,
              })}
            </Text>
            {errorText("bodyMarkdown") && (
              <span role="alert" className="text-body-small text-danger">
                {errorText("bodyMarkdown")}
              </span>
            )}
          </div>
          <div
            aria-label={t("articlePreview")}
            role="region"
            className={`${bodyTab === "write" ? "hidden md:block" : "block"} rounded-medium border border-border p-four`}
          >
            <Text variant="label" as="p" muted className="mb-three hidden md:block">
              {t("articlePreview")}
            </Text>
            <LearnArticleBody markdown={values.bodyMarkdown} />
          </div>
        </div>
      </div>

      {article && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-four gap-y-one text-body-small text-text-muted">
          <dt>{t("articleSourceTopic")}</dt>
          <dd className="whitespace-pre-wrap">{savedSourceTopic ?? t("articleNone")}</dd>
          <dt>{t("articleCreatedAt")}</dt>
          <dd>{formatDate(article.createdAt)}</dd>
          <dt>{t("articleUpdatedAt")}</dt>
          <dd>{formatDate(updatedAt)}</dd>
          <dt>{t("articlePublishedAt")}</dt>
          <dd>{formatDate(publishedAt)}</dd>
        </dl>
      )}

      <div className="flex flex-wrap items-center gap-three">
        <Button type="submit" disabled={saving || drafting} aria-busy={saving}>
          {saving ? t("saving") : t("articleSave")}
        </Button>
        {savedNotice && (
          <Text variant="bodySmall" role="status">
            {t("articleSaved")}
          </Text>
        )}
        {formError && (
          <span role="alert" className="text-body-small text-danger">
            {formError}
          </span>
        )}
      </div>
    </form>
  );
}
