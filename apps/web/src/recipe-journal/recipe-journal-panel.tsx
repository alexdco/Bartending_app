"use client";

import { useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  COUNTER_ANNOUNCE_THRESHOLD,
  NOTE_BODY_MAX,
  charLength,
  clampToLength,
  formatMadeOn,
  withRemovedRows,
  type RestorableEntry,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { Link } from "@/i18n/navigation";
import { EntryRow, LiveAnnouncement, RemovedRow, useRemovedEntries } from "./entry-rows";
import { newEntryForToday, useLogMake, useRecipeJournal, useSaveNote } from "./use-recipe-journal";

// Spec 0079 AC-1 to AC-6, AC-13: "My notes" after the instructions. Loads on
// the client only, so the recipe page's cached HTML never holds private
// data; hidden from print (AC-10).

interface RecipeJournalPanelProps {
  readonly recipeId: string;
  /** The translated recipe name the page already has. */
  readonly drinkName: string;
}

export function RecipeJournalPanel({ recipeId, drinkName }: RecipeJournalPanelProps) {
  const t = useTranslations("recipeJournal");
  const journal = useRecipeJournal(recipeId);

  return (
    <section
      aria-labelledby="recipe-journal-heading"
      className="flex flex-col gap-three rounded-medium border border-border bg-surface p-four print:hidden"
    >
      <div className="flex flex-col gap-half">
        <Text variant="heading" as="h2" id="recipe-journal-heading">
          {t("title")}
        </Text>
        <Text variant="bodySmall" muted>
          {t("privateHint")}
        </Text>
      </div>

      {journal.error ? (
        <div className="flex flex-wrap items-center gap-three">
          <Text variant="body">{t("loadError")}</Text>
          <Button variant="secondary" onClick={() => void journal.refetch()}>
            {t("retry")}
          </Button>
        </div>
      ) : journal.data === undefined ? (
        <PanelSkeleton label={t("loading")} />
      ) : (
        <>
          <NoteSection recipeId={recipeId} noteBody={journal.data.noteBody} />
          <MadeItSection
            recipeId={recipeId}
            drinkName={drinkName}
            makeCount={journal.data.makeCount}
            lastMadeOn={journal.data.lastMadeOn}
            latest={journal.data.latest.map((entry) => ({ ...entry, recipeId }))}
          />
        </>
      )}
    </section>
  );
}

function PanelSkeleton({ label }: { readonly label: string }) {
  return (
    <div role="status" aria-label={label} className="flex animate-pulse flex-col gap-two">
      <div className="h-4 w-2/3 rounded-small bg-surface-selected" />
      <div className="h-4 w-1/2 rounded-small bg-surface-selected" />
      <div className="h-9 w-32 rounded-medium bg-surface-selected" />
    </div>
  );
}

interface NoteSectionProps {
  readonly recipeId: string;
  readonly noteBody: string | null;
}

/**
 * AC-2: the note, or "Add a note". The draft lives in local state from the
 * moment the box opens, so a focus refetch never replaces typed text.
 */
function NoteSection({ recipeId, noteBody }: NoteSectionProps) {
  const t = useTranslations("recipeJournal");
  const tCommon = useTranslations("common");
  const saveNote = useSaveNote(recipeId);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = () => {
    setDraft(noteBody ?? "");
    setError(null);
  };
  const close = () => {
    setDraft(null);
    setError(null);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (draft === null) {
      return;
    }
    setError(null);
    saveNote.mutate(
      { before: noteBody, text: draft },
      {
        onSuccess: (result) => (result.ok ? close() : setError(t("noteSaveFailed"))),
        onError: () => setError(t("noteSaveFailed")),
      },
    );
  };

  if (draft === null) {
    return noteBody === null ? (
      <div>
        <Button variant="secondary" onClick={open}>
          {t("addNote")}
        </Button>
      </div>
    ) : (
      <div className="flex flex-col gap-two">
        <Text variant="body" className="whitespace-pre-line break-words">
          {noteBody}
        </Text>
        <div>
          <button
            type="button"
            onClick={open}
            className="rounded-small text-label font-medium text-accent-soft underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {t("editNote")}
          </button>
        </div>
      </div>
    );
  }

  const remaining = NOTE_BODY_MAX - charLength(draft);
  return (
    <form onSubmit={submit} className="flex flex-col gap-two">
      <label htmlFor="recipe-note" className="text-label font-medium text-text">
        {t("noteLabel")}
      </label>
      <textarea
        id="recipe-note"
        // eslint-disable-next-line jsx-a11y/no-autofocus -- the user just asked to write
        autoFocus
        rows={4}
        value={draft}
        maxLength={NOTE_BODY_MAX}
        aria-describedby="recipe-note-counter"
        onChange={(event) => setDraft(clampToLength(event.target.value, NOTE_BODY_MAX))}
        className="w-full rounded-small border border-border bg-surface-control px-three py-two text-body text-text placeholder:text-text-muted"
      />
      <Text variant="bodySmall" as="span" muted id="recipe-note-counter" aria-hidden="true">
        {t("counter", { remaining })}
      </Text>
      {/* AC-13: the counter is announced only when 100 or fewer remain. */}
      <LiveAnnouncement
        text={remaining <= COUNTER_ANNOUNCE_THRESHOLD ? t("counter", { remaining }) : ""}
      />
      {error && (
        <Text variant="bodySmall" as="span" role="alert" className="text-danger">
          {error}
        </Text>
      )}
      <div className="flex gap-two">
        <Button type="submit" disabled={saveNote.isPending}>
          {tCommon("save")}
        </Button>
        <Button type="button" variant="secondary" onClick={close}>
          {tCommon("cancel")}
        </Button>
      </div>
    </form>
  );
}

interface MadeItSectionProps {
  readonly recipeId: string;
  readonly drinkName: string;
  readonly makeCount: number;
  readonly lastMadeOn: string | null;
  readonly latest: readonly RestorableEntry[];
}

/** AC-3, AC-4, AC-6: one tap log, the count line, and the latest 3. */
function MadeItSection({ recipeId, drinkName, makeCount, lastMadeOn, latest }: MadeItSectionProps) {
  const t = useTranslations("recipeJournal");
  const locale = useLocale();
  const logMake = useLogMake(recipeId);
  const removedState = useRemovedEntries<RestorableEntry>();
  const [logError, setLogError] = useState<string | null>(null);

  const log = () => {
    setLogError(null);
    const fail = (limit: boolean) =>
      setLogError(
        limit ? t("logLimit", { drink: drinkName }) : t("logFailed", { drink: drinkName }),
      );
    logMake.mutate(newEntryForToday(), {
      onSuccess: (result) => {
        if (!result.ok) {
          fail(result.error === "made_it_limit");
        }
      },
      onError: () => fail(false),
    });
  };

  const items = withRemovedRows(
    latest,
    removedState.removed.filter((entry) => entry.recipeId === recipeId),
  );

  return (
    <div className="flex flex-col gap-two">
      <div className="flex flex-wrap items-center gap-three">
        {/* WCAG 2.5.3: the accessible name starts with the visible text, and the
            hidden drink name keeps the context for screen readers (spec 0058). */}
        <Button onClick={log}>
          {t("madeThis")}
          <span className="sr-only"> ({drinkName})</span>
        </Button>
        {makeCount === 0 || lastMadeOn === null ? (
          <Text variant="body" muted>
            {t("notMadeYet")}
          </Text>
        ) : (
          <Text variant="body">
            {t("madeCount", { count: makeCount, date: formatMadeOn(lastMadeOn, locale) })}
          </Text>
        )}
      </div>
      {logError && (
        <Text variant="bodySmall" as="span" role="alert" className="text-danger">
          {logError}
        </Text>
      )}

      {items.length > 0 && (
        <ul className="flex flex-col">
          {items.map((item) =>
            item.kind === "entry" ? (
              <EntryRow
                key={item.entry.id}
                entry={item.entry}
                drinkName={drinkName}
                error={removedState.errors[item.entry.id]}
                onRemove={removedState.remove}
              />
            ) : (
              <RemovedRow
                key={item.entry.id}
                entry={item.entry}
                error={removedState.errors[item.entry.id]}
                undoDisabled={removedState.pending.has(item.entry.id)}
                onUndo={removedState.undo}
                onExpire={removedState.expire}
              />
            ),
          )}
        </ul>
      )}
      <LiveAnnouncement text={removedState.announcement} />

      {makeCount >= 1 && (
        <div>
          <Link
            href="/saved/made-it"
            className="rounded-small text-label font-medium text-accent-soft underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {t("seeAll")}
          </Link>
        </div>
      )}
    </div>
  );
}
