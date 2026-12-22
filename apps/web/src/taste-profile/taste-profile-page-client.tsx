"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  NEUTRAL_TASTE_VALUES,
  visibleTasteAxes,
  withTaste,
  type TasteValues,
} from "@bartendingapp/shared";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Text } from "@/components/text";
import { Link } from "@/i18n/navigation";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";
import { buildSearchUrl } from "@/recipes/search-url";
import { TasteScale } from "./taste-scale";
import {
  useResetTasteProfile,
  useSaveFirstTasteProfile,
  useTasteEditor,
  useTasteProfileState,
} from "./use-taste-profile";

/**
 * Spec 0081 AC-3 to AC-5, AC-8: the taste profile page. A skeleton while the
 * profile loads, an error with Retry if that fails (never the first take
 * quiz, whose Save could overwrite a real profile), the first take quiz with
 * "Save my tastes" when there is no profile, and the autosave editor with
 * Reset when there is one.
 */
export function TasteProfilePageClient() {
  const t = useTranslations("tasteProfile");
  const profile = useTasteProfileState();
  const [justSaved, setJustSaved] = useState(false);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-four p-six">
      <BackButton />
      <Text variant="display" as="h1">
        {t("title")}
      </Text>
      <Text muted>{t("intro")}</Text>

      {profile.status === "pending" ? (
        <TasteProfileSkeleton label={t("loading")} />
      ) : profile.status === "error" ? (
        <EmptyState
          title={t("loadErrorTitle")}
          description={t("loadErrorDescription")}
          action={<Button onClick={profile.retry}>{t("retry")}</Button>}
        />
      ) : profile.status === "none" || profile.profile === null ? (
        <FirstTakeQuiz onSaved={() => setJustSaved(true)} />
      ) : (
        <>
          {justSaved && <SavedConfirmation />}
          <TasteEditor values={profile.profile.values} onReset={() => setJustSaved(false)} />
        </>
      )}
    </div>
  );
}

function TasteProfileSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-four">
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="flex flex-col gap-two" aria-hidden="true">
          <div className="h-5 w-24 animate-pulse rounded-small bg-surface-selected" />
          <div className="h-12 w-full animate-pulse rounded-medium bg-surface-selected" />
        </div>
      ))}
    </div>
  );
}

function TasteScales({
  values,
  onChange,
}: {
  values: TasteValues;
  onChange: (values: TasteValues) => void;
}) {
  // AC-9: Strong is hidden in mocktails only mode; its saved value is kept.
  const { mocktailsOnly } = useMocktailsQuery();
  return (
    <div className="flex flex-col gap-five">
      {visibleTasteAxes(mocktailsOnly).map((axis) => (
        <TasteScale
          key={axis}
          axis={axis}
          value={values[axis]}
          onValueChange={(value) => onChange(withTaste(values, axis, value))}
        />
      ))}
    </div>
  );
}

/** AC-3: nothing is saved until "Save my tastes"; leaving saves nothing. */
function FirstTakeQuiz({ onSaved }: { onSaved: () => void }) {
  const t = useTranslations("tasteProfile");
  const [values, setValues] = useState<TasteValues>(NEUTRAL_TASTE_VALUES);
  const save = useSaveFirstTasteProfile();

  return (
    <form
      className="flex flex-col gap-five"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(values, { onSuccess: onSaved });
      }}
    >
      <TasteScales values={values} onChange={setValues} />
      {save.isError && (
        <p role="alert" className="text-body-small text-danger">
          {t("saveError")}
        </p>
      )}
      <Button type="submit" disabled={save.isPending} className="self-start">
        {save.isPending ? t("saving") : t("saveFirst")}
      </Button>
    </form>
  );
}

/** AC-3: shown once after the first save, with where to see it at work. */
function SavedConfirmation() {
  const t = useTranslations("tasteProfile");
  return (
    <div
      role="status"
      className="flex flex-col gap-two rounded-large border border-border bg-surface p-four"
    >
      <Text variant="label">{t("savedTitle")}</Text>
      <div className="flex flex-wrap gap-four">
        <Link
          href={buildSearchUrl("", "for_you")}
          className="text-label text-accent-soft underline"
        >
          {t("savedSearchLink")}
        </Link>
        <Link href="/" className="text-label text-accent-soft underline">
          {t("savedHomeLink")}
        </Link>
      </div>
    </div>
  );
}

/** AC-4, AC-5: autosave (no Save button), inline error with Retry, Reset. */
function TasteEditor({ values, onReset }: { values: TasteValues; onReset: () => void }) {
  const t = useTranslations("tasteProfile");
  const editor = useTasteEditor();
  const reset = useResetTasteProfile();

  return (
    <div className="flex flex-col gap-five">
      <Text variant="bodySmall" muted>
        {t("autosaveNote")}
      </Text>
      <TasteScales values={values} onChange={editor.change} />
      {editor.failed && (
        <div role="alert" className="flex flex-wrap items-center gap-three">
          <p className="text-body-small text-danger">{t("autosaveError")}</p>
          <Button variant="secondary" onClick={editor.retry}>
            {t("retry")}
          </Button>
        </div>
      )}
      {reset.isError && (
        <p role="alert" className="text-body-small text-danger">
          {t("resetError")}
        </p>
      )}
      <Button
        variant="secondary"
        className="self-start"
        disabled={reset.isPending}
        onClick={() => {
          if (!window.confirm(t("resetConfirm"))) return;
          reset.mutate(undefined, { onSuccess: onReset });
        }}
      >
        {t("reset")}
      </Button>
    </div>
  );
}
