import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from "react-native";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { useTranslation } from "react-i18next";
import {
  COMMENT_MAX,
  MADE_ON_MIN,
  UNDO_WINDOW_MS,
  checkComment,
  clampToLength,
  formatMadeOn,
  isMadeOnInRange,
  localDateString,
  parseMadeOn,
  type RestorableEntry,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { useEditEntry, useRemoveEntry, useRestoreEntry } from "./use-recipe-journal";

// Spec 0079 AC-5, AC-6, AC-13: one entry's row with Edit and Remove, its
// edit form with the native date picker, and the "Entry removed · Undo" row.
// Used by the recipe screen panel and the Made it history.

/** A `YYYY-MM-DD` as a local Date at midnight, for the picker. */
function localDateFromMadeOn(madeOn: string): Date {
  const parts = parseMadeOn(madeOn);
  return parts ? new Date(parts.year, parts.month - 1, parts.day) : new Date();
}

/** A small text button, at least 44 points tall. */
export function TextButton({
  label,
  accessibilityLabel,
  disabled,
  onPress,
}: {
  readonly label: string;
  readonly accessibilityLabel?: string;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: disabled === true }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={(state) => [styles.textButton, { opacity: disabled ? 0.5 : state.pressed ? 0.7 : 1 }]}
    >
      <Text variant="label" style={{ color: theme.accent }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ErrorText({ children }: { readonly children: ReactNode }) {
  const theme = useTheme();
  return (
    <Text variant="bodySmall" accessibilityRole="alert" style={{ color: theme.danger }}>
      {children}
    </Text>
  );
}

export interface RemovedState<T extends RestorableEntry> {
  readonly removed: readonly T[];
  readonly errors: Readonly<Record<string, string>>;
  readonly pending: ReadonlySet<string>;
  readonly remove: (entry: T) => void;
  readonly undo: (entry: T) => void;
  readonly expire: (id: string) => void;
}

const without = (record: Readonly<Record<string, string>>, id: string) =>
  Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));

/** AC-6: Remove deletes at once; Undo restores the same row within its window. */
export function useRemovedEntries<T extends RestorableEntry>(): RemovedState<T> {
  const { t } = useTranslation();
  const removeEntry = useRemoveEntry();
  const restoreEntry = useRestoreEntry();
  const [removed, setRemoved] = useState<readonly T[]>([]);
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  const drop = useCallback((id: string) => {
    setRemoved((current) => current.filter((entry) => entry.id !== id));
  }, []);

  const remove = useCallback(
    (entry: T) => {
      setRemoved((current) => [...current.filter((e) => e.id !== entry.id), entry]);
      setErrors((current) => without(current, entry.id));
      setPending((current) => new Set([...current, entry.id]));
      AccessibilityInfo.announceForAccessibility(t("recipeJournal.entryRemoved"));
      const fail = () => {
        drop(entry.id);
        setErrors((current) => ({ ...current, [entry.id]: t("recipeJournal.removeFailed") }));
      };
      removeEntry.mutate(entry, {
        onSuccess: (result) => {
          if (!result.ok) {
            fail();
          }
        },
        onError: fail,
        onSettled: () =>
          setPending((current) => new Set([...current].filter((id) => id !== entry.id))),
      });
    },
    [drop, removeEntry, t],
  );

  const undo = useCallback(
    (entry: T) => {
      const fail = () =>
        setErrors((current) => ({ ...current, [entry.id]: t("recipeJournal.restoreFailed") }));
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

  return { removed, errors, pending, remove, undo, expire };
}

interface EntryRowProps<T extends RestorableEntry> {
  readonly entry: T;
  readonly drinkName: string;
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
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const [editing, setEditing] = useState(false);
  const date = formatMadeOn(entry.madeOn, locale);

  return (
    <View style={[styles.row, { borderTopColor: theme.border }]}>
      {lead}
      <View style={styles.rowMain}>
        <View style={styles.rowText}>
          <Text variant="body">{date}</Text>
          {entry.comment !== null && (
            <Text variant="bodySmall" muted>
              {entry.comment}
            </Text>
          )}
        </View>
        {!editing && (
          <View style={styles.actions}>
            <TextButton
              label={t("recipeJournal.edit")}
              accessibilityLabel={t("recipeJournal.editEntryLabel", { date })}
              onPress={() => setEditing(true)}
            />
            <TextButton
              label={t("recipeJournal.remove")}
              accessibilityLabel={t("recipeJournal.removeEntryLabel", { date })}
              onPress={() => onRemove(entry)}
            />
          </View>
        )}
      </View>
      {editing && (
        <EntryEditForm entry={entry} drinkName={drinkName} onDone={() => setEditing(false)} />
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </View>
  );
}

interface EntryEditFormProps {
  readonly entry: RestorableEntry;
  readonly drinkName: string;
  readonly onDone: () => void;
}

/** AC-5: the native picker bounded to 2000-01-01 and local today, plus a comment. */
function EntryEditForm({ entry, drinkName, onDone }: EntryEditFormProps) {
  const { t } = useTranslation();
  const locale = useActiveLocale();
  const editEntry = useEditEntry();
  const [madeOn, setMadeOn] = useState(entry.madeOn);
  const [comment, setComment] = useState(entry.comment ?? "");
  const [error, setError] = useState<string | null>(null);
  const today = localDateString(new Date());
  // MADE_ON_MIN matches the database check; today is the device's own.
  const minimumDate = localDateFromMadeOn(MADE_ON_MIN);
  const maximumDate = localDateFromMadeOn(today);

  const onPick = (_event: unknown, picked: Date) => setMadeOn(localDateString(picked));

  // Android opens the dialog imperatively from the button press. The
  // declarative component reopens its dialog whenever a callback prop changes,
  // so a re-render while it was open dismissed it at once.
  const openAndroidPicker = () =>
    DateTimePickerAndroid.open({
      value: localDateFromMadeOn(madeOn),
      mode: "date",
      minimumDate,
      maximumDate,
      onValueChange: onPick,
    });

  const save = () => {
    const commentCheck = checkComment(comment);
    if (!isMadeOnInRange(madeOn, today)) {
      setError(t("recipeJournal.entryFuture"));
      return;
    }
    if (!commentCheck.ok) {
      setError(t("recipeJournal.entrySaveFailed"));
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
            setError(t("recipeJournal.entryFuture"));
          } else if (result.error === "made_it_limit") {
            setError(t("recipeJournal.entryLimit", { drink: drinkName }));
          } else {
            setError(t("recipeJournal.entrySaveFailed"));
          }
        },
        onError: () => setError(t("recipeJournal.entrySaveFailed")),
      },
    );
  };

  return (
    <View style={styles.form}>
      <Text variant="label">{t("recipeJournal.dateLabel")}</Text>
      {Platform.OS === "android" && (
        <Button
          variant="secondary"
          accessibilityLabel={`${t("recipeJournal.dateLabel")}, ${formatMadeOn(madeOn, locale)}`}
          onPress={openAndroidPicker}
        >
          {formatMadeOn(madeOn, locale)}
        </Button>
      )}
      {Platform.OS === "ios" && (
        <DateTimePicker
          value={localDateFromMadeOn(madeOn)}
          mode="date"
          display="compact"
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          accessibilityLabel={t("recipeJournal.dateLabel")}
          onValueChange={onPick}
        />
      )}
      <Input
        label={t("recipeJournal.commentLabel")}
        value={comment}
        maxLength={COMMENT_MAX}
        onChangeText={(text) => setComment(clampToLength(text, COMMENT_MAX))}
      />
      {error && <ErrorText>{error}</ErrorText>}
      <View style={styles.formButtons}>
        <Button onPress={save} disabled={editEntry.isPending}>
          {t("recipeJournal.save")}
        </Button>
        <Button variant="secondary" onPress={onDone}>
          {t("common.cancel")}
        </Button>
      </View>
    </View>
  );
}

interface RemovedRowProps<T extends RestorableEntry> {
  readonly entry: T;
  readonly error?: string;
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
  const { t } = useTranslation();
  const theme = useTheme();
  useEffect(() => {
    const timer = setTimeout(() => onExpire(entry.id), UNDO_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [entry.id, onExpire]);

  return (
    <View style={[styles.row, { borderTopColor: theme.border }]}>
      <View style={styles.removedLine}>
        <Text variant="body" muted>
          {t("recipeJournal.entryRemoved")}
        </Text>
        <Text variant="body" muted importantForAccessibility="no" accessible={false}>
          ·
        </Text>
        <TextButton
          label={t("recipeJournal.undo")}
          disabled={undoDisabled}
          onPress={() => onUndo(entry)}
        />
      </View>
      {error && <ErrorText>{error}</ErrorText>}
    </View>
  );
}

const styles = StyleSheet.create({
  textButton: {
    minHeight: 44,
    justifyContent: "center",
  },
  row: {
    gap: Spacing.one,
    paddingVertical: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rowMain: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
  },
  rowText: {
    flex: 1,
    gap: Spacing.half,
  },
  actions: {
    flexDirection: "row",
    gap: Spacing.three,
  },
  form: {
    gap: Spacing.two,
  },
  formButtons: {
    flexDirection: "row",
    gap: Spacing.two,
  },
  removedLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
});
