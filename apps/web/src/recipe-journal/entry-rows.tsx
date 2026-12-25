"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  COMMENT_MAX,
  MADE_ON_MIN,
  UNDO_WINDOW_MS,
  checkComment,
  clampToLength,
  formatMadeOn,
  isMadeOnInRange,
  localDateString,
  type RestorableEntry,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Text } from "@/components/text";
import { useEditEntry, useRemoveEntry, useRestoreEntry } from "./use-recipe-journal";

// Spec 0079 AC-5, AC-6, AC-13: one entry's row with Edit and Remove, its
// edit form, and the "Entry removed · Undo" row. Used by the recipe page
// panel and the Made it history.

const linkButtonClass =
  "rounded-small text-label font-medium text-accent-soft underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50";

export interface RemovedState<T extends RestorableEntry> {
  /** Entries inside their Undo window, each shown in its own place. */
  readonly removed: readonly T[];
  /** Per entry messages ("Couldn't remove…", "Couldn't restore…"). */
  readonly errors: Readonly<Record<string, string>>;
  /** Entries whose delete is still in flight (Undo waits for it). */
  readonly pending: ReadonlySet<string>;
  /** The polite live announcement text. */
  readonly announcement: string;
  readonly remove: (entry: T) => void;
  readonly undo: (entry: T) => void;
  readonly expire: (id: string) => void;
}

const without = (record: Readonly<Record<string, string>>, id: string) =>
  Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));

/** AC-6: Remove deletes at once; Undo restores the same row within its window. */
export function useRemovedEntries<T extends RestorableEntry>(): RemovedState<T> {
  const t = useTranslations("recipeJournal");
  const removeEntry = useRemoveEntry();
  const restoreEntry = useRestoreEntry();
  const [removed, setRemoved] = useState<readonly T[]>([]);
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [announcement, setAnnouncement] = useState("");

  const drop = useCallback((id: string) => {
    setRemoved((current) => current.filter((entry) => entry.id !== id));
  }, []);

  const settle = useCallback((id: string) => {
    setPending((current) => new Set([...current].filter((existing) => existing !== id)));
  }, []);

  const remove = useCallback(
    (entry: T) => {
      setRemoved((current) => [...current.filter((e) => e.id !== entry.id), entry]);
      setErrors((current) => without(current, entry.id));
      setPending((current) => new Set([...current, entry.id]));
      // Re-setting the same text would not be announced twice.
      setAnnouncement((current) =>
        current === t("entryRemoved") ? `${t("entryRemoved")} ` : t("entryRemoved"),
      );
      const fail = () => {
        drop(entry.id);
        setErrors((current) => ({ ...current, [entry.id]: t("removeFailed") }));
      };
      removeEntry.mutate(entry, {
        onSuccess: (result) => {
          if (!result.ok) {
            fail();
          }
        },
        onError: fail,
        onSettled: () => settle(entry.id),
      });
    },
    [drop, removeEntry, settle, t],
  );

  const undo = useCallback(
    (entry: T) => {
      const fail = () => setErrors((current) => ({ ...current, [entry.id]: t("restoreFailed") }));
      restoreEntry.mutate(entry, {
        onSuccess: (result) => {
          if (result.ok) {
            drop(entry.id);
            setErrors((current) => without(current, entry.id));
          } else {
            fail();
          }
        },
        onError: fail,
      });
    },
    [drop, restoreEntry, t],
  );

  const expire = useCallback(
    (id: string) => {
      drop(id);
      setErrors((current) => without(current, id));
    },
    [drop],
  );

  return { removed, errors, pending, announcement, remove, undo, expire };
}

/** AC-6, AC-13: a polite live region for "Entry removed". */
export function LiveAnnouncement({ text }: { readonly text: string }) {
  return (
    <span className="sr-only" aria-live="polite" role="status">
      {text}
    </span>
  );
}

interface EntryRowProps<T extends RestorableEntry> {
  readonly entry: T;
  /** The translated drink name, for messages (AC-5). */
  readonly drinkName: string;
  /** Shown before the date, e.g. the drink's thumbnail and name in history. */
  readonly lead?: ReactNode;
  readonly error?: string;
  readonly onRemove: (entry: T) => void;
}

/** AC-4, AC-5: date, comment, Edit, and Remove; Edit opens the form in place. */
export function EntryRow<T extends RestorableEntry>({
  entry,
  drinkName,
  lead,
  error,
  onRemove,
}: EntryRowProps<T>) {
  const t = useTranslations("recipeJournal");
  const locale = useLocale();
  const [editing, setEditing] = useState(false);
  const date = formatMadeOn(entry.madeOn, locale);

  return (
    <li className="flex flex-col gap-one border-t border-border py-two first:border-t-0">
      <div className="flex items-start gap-three">
        {lead}
        <div className="flex min-w-0 flex-1 flex-col">
          <Text variant="body" as="span">
            {date}
          </Text>
          {entry.comment !== null && (
            <Text variant="bodySmall" as="span" muted className="break-words">
              {entry.comment}
            </Text>
          )}
        </div>
        {!editing && (
          <div className="flex shrink-0 gap-three">
            <button
              type="button"
              className={linkButtonClass}
              aria-label={t("editEntryLabel", { date })}
              onClick={() => setEditing(true)}
            >
              {t("edit")}
            </button>
            <button
              type="button"
              className={linkButtonClass}
              aria-label={t("removeEntryLabel", { date })}
              onClick={() => onRemove(entry)}
            >
              {t("remove")}
            </button>
          </div>
        )}
      </div>
      {editing && (
        <EntryEditForm entry={entry} drinkName={drinkName} onDone={() => setEditing(false)} />
      )}
      {error && (
        <Text variant="bodySmall" as="span" role="alert" className="text-danger">
          {error}
        </Text>
      )}
    </li>
  );
}

interface EntryEditFormProps {
  readonly entry: RestorableEntry;
  readonly drinkName: string;
  readonly onDone: () => void;
}

/** AC-5: native date input bounded to 2000-01-01 and local today, plus a comment. */
function EntryEditForm({ entry, drinkName, onDone }: EntryEditFormProps) {
  const t = useTranslations("recipeJournal");
  const tCommon = useTranslations("common");
  const editEntry = useEditEntry();
  const [madeOn, setMadeOn] = useState(entry.madeOn);
  const [comment, setComment] = useState(entry.comment ?? "");
  const [error, setError] = useState<string | null>(null);
  const today = localDateString(new Date());

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const commentCheck = checkComment(comment);
    if (!isMadeOnInRange(madeOn, today)) {
      setError(t("entryFuture"));
      return;
    }
    if (!commentCheck.ok) {
      setError(t("entrySaveFailed"));
      return;
    }
    setError(null);
    editEntry.mutate(
      { id: entry.id, recipeId: entry.recipeId, madeOn, comment: commentCheck.comment },
      {
        onSuccess: (result) => {
          if (result.ok) {
            onDone();
          } else if (result.error === "made_on_in_future") {
            setError(t("entryFuture"));
          } else if (result.error === "made_it_limit") {
            setError(t("entryLimit", { drink: drinkName }));
          } else {
            setError(t("entrySaveFailed"));
          }
        },
        onError: () => setError(t("entrySaveFailed")),
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-two">
      <Input
        type="date"
        label={t("dateLabel")}
        required
        min={MADE_ON_MIN}
        max={today}
        value={madeOn}
        onChange={(event) => setMadeOn(event.target.value)}
      />
      <Input
        label={t("commentLabel")}
        value={comment}
        maxLength={COMMENT_MAX}
        onChange={(event) => setComment(clampToLength(event.target.value, COMMENT_MAX))}
      />
      {error && (
        <Text variant="bodySmall" as="span" role="alert" className="text-danger">
          {error}
        </Text>
      )}
      <div className="flex gap-two">
        <Button type="submit" disabled={editEntry.isPending}>
          {tCommon("save")}
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          {tCommon("cancel")}
        </Button>
      </div>
    </form>
  );
}

interface RemovedRowProps<T extends RestorableEntry> {
  readonly entry: T;
  readonly error?: string;
  /** Undo waits until the delete has settled, so the two can't cross. */
  readonly undoDisabled: boolean;
  readonly onUndo: (entry: T) => void;
  readonly onExpire: (id: string) => void;
}

/** AC-6: "Entry removed · Undo" for 5 seconds, each row with its own window. */
export function RemovedRow<T extends RestorableEntry>({
  entry,
  error,
  undoDisabled,
  onUndo,
  onExpire,
}: RemovedRowProps<T>) {
  const t = useTranslations("recipeJournal");
  useEffect(() => {
    const timer = window.setTimeout(() => onExpire(entry.id), UNDO_WINDOW_MS);
    return () => window.clearTimeout(timer);
  }, [entry.id, onExpire]);

  return (
    <li className="flex flex-col gap-one border-t border-border py-two first:border-t-0">
      <div className="flex items-center gap-two">
        <Text variant="body" as="span" muted>
          {t("entryRemoved")}
        </Text>
        <span aria-hidden="true" className="text-text-muted">
          ·
        </span>
        <button
          type="button"
          className={linkButtonClass}
          disabled={undoDisabled}
          onClick={() => onUndo(entry)}
        >
          {t("undo")}
        </button>
      </div>
      {error && (
        <Text variant="bodySmall" as="span" role="alert" className="text-danger">
          {error}
        </Text>
      )}
    </li>
  );
}
