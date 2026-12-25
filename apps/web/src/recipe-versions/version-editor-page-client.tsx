"use client";

import { useId, useRef, useState, type MouseEvent } from "react";
import { useTranslations } from "next-intl";
import {
  buildMocktailVersion,
  buildRecipeSlugPath,
  extractIdFromRecipeSlug,
  hasVersionDraftErrors,
  moveDraftLine,
  validateVersionDraft,
  versionDraftFromMocktail,
  versionDraftFromRecipe,
  versionDraftFromSwap,
  versionDraftFromVersion,
  versionDraftsEqual,
  withTypedLineName,
  VERSION_INSTRUCTIONS_MAX,
  VERSION_LINE_NAME_MAX,
  VERSION_LINES_MAX,
  VERSION_MEASURE_MAX,
  VERSION_NAME_MAX,
  type RecipeVersionDetail,
  type RecipeVersionError,
  type RecipeVersionOrigin,
  type VersionDraft,
  type VersionDraftLine,
  type VersionFieldError,
} from "@bartendingapp/shared";
import { useLeaveGuard } from "@/admin/leave-guard";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Link, useRouter } from "@/i18n/navigation";
import { useRecipeDetail } from "@/recipes/use-recipe-detail";
import { useSubmissionIngredientSuggestions } from "@/submissions/use-submissions";
import { SECONDARY_LINK_CLASS } from "./version-header";
import { editorStartOrigin, VERSION_QUERY, type EditorStart } from "./version-query";
import {
  useDeleteRecipeVersion,
  useRecipeVersion,
  useSaveRecipeVersion,
} from "./use-recipe-versions";

// Spec 0083 AC-1 to AC-5, AC-11, AC-12, AC-14, AC-18: the version editor.
// A new version loads the recipe on the client and starts from it, from the
// mocktail version (AC-11), or from a Quick Build swap (AC-12). Edit loads
// the saved version, so it also works once the original is gone (AC-9).
// Nothing here is server rendered.

export interface VersionEditorPageClientProps {
  /** The recipe route's slug; null when editing from My versions. */
  slug: string | null;
  /** Edit a saved version instead of starting a new one. */
  editId: string | null;
  start: EditorStart;
}

/** What the form needs of the original. */
interface EditorContext {
  readonly recipeId: string | null;
  readonly recipeName: string;
  /** Set while the original can be opened; else the version opens standalone. */
  readonly slugPath: string | null;
}

export function VersionEditorPageClient({ slug, editId, start }: VersionEditorPageClientProps) {
  const t = useTranslations("recipeVersion");
  const slugRecipeId = slug ? (extractIdFromRecipeSlug(slug) ?? "") : "";
  const existing = useRecipeVersion(editId);
  const recipe = useRecipeDetail(slugRecipeId, { enabled: editId === null && slugRecipeId !== "" });
  // Bumped by Reload after a stale save (AC-18) to remount the form.
  const [formKey, setFormKey] = useState(0);

  const failed = editId !== null ? existing.isError : recipe.isError;
  const pending = editId !== null ? existing.isPending : recipe.isPending;
  if (failed) {
    return (
      <EmptyState
        title={t("editorLoadError")}
        action={
          <Button
            onClick={() => {
              void (editId !== null ? existing.refetch() : recipe.refetch());
            }}
          >
            {t("retry")}
          </Button>
        }
      />
    );
  }
  if (pending) {
    return (
      <div className="flex justify-center p-six">
        <Spinner label={t("loading")} />
      </div>
    );
  }

  if (editId !== null) {
    const version = existing.data;
    if (!version) {
      return <EmptyState title={t("versionUnavailable")} />;
    }
    const recipeName = version.originalDisplayName ?? version.originalName;
    const context: EditorContext = {
      recipeId: version.recipeId,
      recipeName,
      slugPath:
        version.originalVisible && version.recipeId
          ? buildRecipeSlugPath(
              version.recipeId,
              recipeName,
              version.originalBaseName ?? recipeName,
            )
          : null,
    };
    return (
      <VersionForm
        key={`${version.updatedAt}-${formKey}`}
        context={context}
        existing={version}
        initial={versionDraftFromVersion(version)}
        origin={version.origin}
        onReload={async () => {
          await existing.refetch();
          setFormKey((key) => key + 1);
        }}
      />
    );
  }

  const detail = recipe.data;
  if (!detail) {
    return <EmptyState title={t("recipeUnavailable")} />;
  }
  const initial =
    start.kind === "mocktail"
      ? versionDraftFromMocktail(
          detail,
          buildMocktailVersion({ ingredients: detail.ingredients, picks: start.picks }),
          t("defaultMocktailName", { recipe: detail.name }),
        )
      : start.kind === "swap"
        ? (versionDraftFromSwap(detail, start.swap, t("defaultName", { recipe: detail.name })) ??
          versionDraftFromRecipe(detail, t("defaultName", { recipe: detail.name })))
        : versionDraftFromRecipe(detail, t("defaultName", { recipe: detail.name }));
  return (
    <VersionForm
      context={{
        recipeId: detail.id,
        recipeName: detail.name,
        slugPath: buildRecipeSlugPath(detail.id, detail.name, detail.baseName),
      }}
      existing={null}
      initial={initial}
      origin={editorStartOrigin(start)}
      onReload={async () => undefined}
    />
  );
}

interface VersionFormProps {
  context: EditorContext;
  existing: RecipeVersionDetail | null;
  /** Read once on mount; the parent keys this form per loaded content. */
  initial: VersionDraft;
  origin: RecipeVersionOrigin;
  onReload: () => Promise<void>;
}

function newVersionId(): string {
  return crypto.randomUUID();
}

function VersionForm({ context, existing, initial, origin, onReload }: VersionFormProps) {
  const t = useTranslations("recipeVersion");
  const router = useRouter();
  const [draft, setDraft] = useState<VersionDraft>(initial);
  const [baseline, setBaseline] = useState<VersionDraft>(initial);
  const [attempted, setAttempted] = useState(false);
  const [saveError, setSaveError] = useState<RecipeVersionError | null>(null);
  const [leaving, setLeaving] = useState(false);
  // One id per new version, kept across retries so a retried create never
  // makes a second row (save_recipe_version step 5).
  const createId = useRef<string>(newVersionId());
  const nextLineKey = useRef(0);
  const save = useSaveRecipeVersion();
  const remove = useDeleteRecipeVersion();

  const dirty = !versionDraftsEqual(draft, baseline);
  useLeaveGuard(dirty && !leaving, t("discardChanges"));

  const errors = validateVersionDraft(draft);
  const showError = (error: VersionFieldError | undefined): string | undefined =>
    error === undefined
      ? undefined
      : error === "too_long"
        ? t("errorTooLong")
        : attempted
          ? t("errorRequired")
          : undefined;

  const listId = useId();
  const [activeLine, setActiveLine] = useState<number | null>(null);
  const activeQuery = activeLine === null ? "" : (draft.lines[activeLine]?.name ?? "");
  const { data: suggestions = [] } = useSubmissionIngredientSuggestions(activeQuery);

  // Where the version shows: the recipe page while the original can be
  // opened, else the standalone view (AC-9), or My versions after a delete.
  const viewHref = (versionId: string | null) => {
    if (context.slugPath) {
      const pathname = `/recipes/${context.slugPath}`;
      return versionId ? { pathname, query: { [VERSION_QUERY]: versionId } } : pathname;
    }
    return versionId ? `/saved/versions/${versionId}` : "/saved/versions";
  };

  const updateLine = (index: number, change: (line: VersionDraftLine) => VersionDraftLine) =>
    setDraft((current) => ({
      ...current,
      lines: current.lines.map((line, i) => (i === index ? change(line) : line)),
    }));

  const onSave = () => {
    setAttempted(true);
    setSaveError(null);
    if (hasVersionDraftErrors(errors) || save.isPending) {
      return;
    }
    save.mutate(
      {
        id: existing?.id ?? createId.current,
        // Ignored on update; a create always has the recipe it started from.
        recipeId: context.recipeId ?? "",
        draft,
        origin,
        expectedUpdatedAt: existing?.updatedAt ?? null,
      },
      {
        onSuccess: (result) => {
          if (!result.ok) {
            setSaveError(result.error);
            return;
          }
          setLeaving(true);
          setBaseline(draft);
          router.replace(viewHref(result.value.id), { scroll: true });
        },
        onError: () => setSaveError("unknown"),
      },
    );
  };

  const onDelete = () => {
    if (!existing || !window.confirm(t("deleteConfirm", { name: existing.name }))) {
      return;
    }
    remove.mutate(
      { id: existing.id, recipeId: existing.recipeId },
      {
        onSuccess: (result) => {
          if (result.ok || result.error === "not_found") {
            setLeaving(true);
            router.replace(viewHref(null));
          }
        },
      },
    );
  };

  const onCancel = (event: MouseEvent<HTMLAnchorElement>) => {
    if (dirty && !window.confirm(t("discardChanges"))) {
      event.preventDefault();
      return;
    }
    setLeaving(true);
  };

  const saveErrorText = (() => {
    switch (saveError) {
      case null:
        return null;
      case "recipe_cap":
        return t("recipeCap", { recipe: context.recipeName });
      case "total_cap":
        return t("totalCap");
      case "stale":
        return t("stale");
      case "recipe_not_found":
        return t("recipeUnavailable");
      default:
        return t("saveFailed");
    }
  })();

  const deleteFailed =
    remove.isError ||
    (remove.data !== undefined && !remove.data.ok && remove.data.error !== "not_found");

  return (
    <div className="flex max-w-2xl flex-col gap-four">
      <BackButton
        fallbackHref={context.slugPath ? `/recipes/${context.slugPath}` : "/saved/versions"}
      />
      <div className="flex flex-col gap-one">
        <Text variant="display" as="h1">
          {existing ? t("editTitle") : t("createTitle")}
        </Text>
        <Text variant="body" muted>
          {t("basedOn", { recipe: context.recipeName })}
        </Text>
      </div>

      <form
        className="flex flex-col gap-four"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSave();
        }}
      >
        <Input
          label={t("nameLabel")}
          value={draft.name}
          onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
          error={showError(errors.name)}
          maxLength={Math.max(VERSION_NAME_MAX, draft.name.length)}
          autoComplete="off"
        />

        <fieldset className="flex flex-col gap-three">
          <legend className="mb-two text-label font-medium text-text">{t("linesLegend")}</legend>
          {draft.lines.map((line, index) => {
            const lineErrors = errors.lineErrors[index] ?? {};
            const label = line.name.trim() || t("lineNumber", { number: index + 1 });
            return (
              <div
                key={line.key}
                className="flex flex-col gap-one rounded-medium border border-border p-three"
              >
                <div className="grid gap-two sm:grid-cols-[2fr_1fr]">
                  <Input
                    label={t("lineNameLabel", { number: index + 1 })}
                    value={line.name}
                    list={listId}
                    onFocus={() => setActiveLine(index)}
                    onChange={(event) =>
                      updateLine(index, (current) =>
                        withTypedLineName(current, event.target.value, suggestions),
                      )
                    }
                    error={showError(lineErrors.name)}
                    maxLength={Math.max(VERSION_LINE_NAME_MAX, line.name.length)}
                    autoComplete="off"
                    className="min-w-0"
                  />
                  <Input
                    label={t("measureLabel", { number: index + 1 })}
                    value={line.measure}
                    onChange={(event) =>
                      updateLine(index, (current) => ({ ...current, measure: event.target.value }))
                    }
                    error={showError(lineErrors.measure)}
                    maxLength={Math.max(VERSION_MEASURE_MAX, line.measure.length)}
                    autoComplete="off"
                    className="min-w-0"
                  />
                </div>
                {line.ingredientId === null && line.name.trim().length > 0 && (
                  <Text variant="bodySmall" muted>
                    {t("freeTextHint")}
                  </Text>
                )}
                <div className="flex flex-wrap gap-two">
                  <Button
                    type="button"
                    variant="secondary"
                    aria-label={t("moveUp", { ingredient: label })}
                    disabled={index === 0}
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        lines: moveDraftLine(current.lines, index, -1),
                      }))
                    }
                  >
                    <span aria-hidden="true">↑</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    aria-label={t("moveDown", { ingredient: label })}
                    disabled={index === draft.lines.length - 1}
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        lines: moveDraftLine(current.lines, index, 1),
                      }))
                    }
                  >
                    <span aria-hidden="true">↓</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    aria-label={t("removeLine", { ingredient: label })}
                    disabled={draft.lines.length === 1}
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        lines: current.lines.filter((_, i) => i !== index),
                      }))
                    }
                  >
                    {t("remove")}
                  </Button>
                </div>
              </div>
            );
          })}
          <datalist id={listId}>
            {suggestions.map((suggestion) => (
              <option key={suggestion.id} value={suggestion.name} />
            ))}
          </datalist>
          {errors.lines && (attempted || errors.lines === "too_many") && (
            <Text variant="bodySmall" className="text-danger" role="alert">
              {errors.lines === "too_many"
                ? t("tooManyLines", { max: VERSION_LINES_MAX })
                : t("errorRequired")}
            </Text>
          )}
          <Button
            type="button"
            variant="secondary"
            className="self-start"
            disabled={draft.lines.length >= VERSION_LINES_MAX}
            onClick={() => {
              nextLineKey.current += 1;
              const key = `new-${nextLineKey.current}`;
              setDraft((current) => ({
                ...current,
                lines: [...current.lines, { key, ingredientId: null, name: "", measure: "" }],
              }));
            }}
          >
            {t("addLine")}
          </Button>
        </fieldset>

        <InstructionsField
          label={t("instructionsLabel")}
          value={draft.instructions}
          onChange={(instructions) => setDraft((current) => ({ ...current, instructions }))}
          error={showError(errors.instructions)}
          maxLength={Math.max(VERSION_INSTRUCTIONS_MAX, draft.instructions.length)}
        />

        {saveErrorText && (
          <div className="flex flex-wrap items-center gap-two" role="alert">
            <Text variant="bodySmall" className="text-danger">
              {saveErrorText}
            </Text>
            {saveError === "stale" && (
              <Button type="button" variant="secondary" onClick={() => void onReload()}>
                {t("reload")}
              </Button>
            )}
          </div>
        )}
        {deleteFailed && (
          <Text variant="bodySmall" className="text-danger" role="alert">
            {t("deleteFailed")}
          </Text>
        )}

        <div className="flex flex-wrap gap-two">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? t("saving") : t("save")}
          </Button>
          <Link
            href={viewHref(existing?.id ?? null)}
            onClick={onCancel}
            className={SECONDARY_LINK_CLASS}
          >
            {t("cancel")}
          </Link>
          {existing && (
            <Button
              type="button"
              variant="secondary"
              onClick={onDelete}
              disabled={remove.isPending}
            >
              {t("delete")}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}

function InstructionsField({
  label,
  value,
  onChange,
  error,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  maxLength: number;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-one">
      <label htmlFor={id} className="text-label font-medium text-text">
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={maxLength}
        rows={6}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`rounded-small border bg-surface-control px-three py-two text-body text-text ${
          error ? "border-danger" : "border-border"
        }`}
      />
      {error && (
        <span id={`${id}-error`} role="alert" className="text-body-small text-danger">
          {error}
        </span>
      )}
    </div>
  );
}
