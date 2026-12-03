import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  COUNTER_ANNOUNCE_THRESHOLD,
  NOTE_BODY_MAX,
  charLength,
  clampToLength,
  formatMadeOn,
  formatNumber,
  withRemovedRows,
  type RestorableEntry,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { Radii, Spacing, TypeScale } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { EntryRow, ErrorText, RemovedRow, TextButton, useRemovedEntries } from "./entry-rows";
import { newEntryForToday, useLogMake, useRecipeJournal, useSaveNote } from "./use-recipe-journal";

// Spec 0079 AC-1 to AC-6, AC-13: "My notes" after the instructions, for any
// session. Reads the caller's own rows only; nothing here is shared.

interface RecipeJournalPanelProps {
  readonly recipeId: string;
  /** The translated recipe name the screen already has. */
  readonly drinkName: string;
}

export function RecipeJournalPanel({ recipeId, drinkName }: RecipeJournalPanelProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const journal = useRecipeJournal(recipeId);

  return (
    <View style={[styles.panel, { borderColor: theme.border, backgroundColor: theme.surface }]}>
      <View style={styles.header}>
        <Text variant="heading" accessibilityRole="header">
          {t("recipeJournal.title")}
        </Text>
        <Text variant="bodySmall" muted>
          {t("recipeJournal.privateHint")}
        </Text>
      </View>

      {journal.error ? (
        <View style={styles.inline}>
          <Text variant="body">{t("recipeJournal.loadError")}</Text>
          <Button variant="secondary" onPress={() => void journal.refetch()}>
            {t("common.retry")}
          </Button>
        </View>
      ) : journal.data === undefined ? (
        <PanelSkeleton label={t("recipeJournal.loading")} />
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
    </View>
  );
}

function PanelSkeleton({ label }: { readonly label: string }) {
  const theme = useTheme();
  const bar = { backgroundColor: theme.surfaceSelected };
  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityRole="progressbar"
      style={styles.skeleton}
    >
      <View style={[styles.skeletonLine, { width: "66%" }, bar]} />
      <View style={[styles.skeletonLine, { width: "50%" }, bar]} />
      <View style={[styles.skeletonButton, bar]} />
    </View>
  );
}

/**
 * AC-2: the note, or "Add a note". The draft lives in local state from the
 * moment the box opens, so a focus refetch never replaces typed text.
 */
function NoteSection({
  recipeId,
  noteBody,
}: {
  readonly recipeId: string;
  readonly noteBody: string | null;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const saveNote = useSaveNote(recipeId);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const announcedLow = useRef(false);

  const remaining = draft === null ? NOTE_BODY_MAX : NOTE_BODY_MAX - charLength(draft);
  const counterText = t("recipeJournal.counter", {
    count: remaining,
    value: formatNumber(remaining, locale, 0),
  });

  // AC-13: announce the counter once it reaches 100 or fewer, then again on
  // each tenth step, so screen reader users hear it without every keystroke.
  useEffect(() => {
    if (draft === null || remaining > COUNTER_ANNOUNCE_THRESHOLD) {
      announcedLow.current = false;
      return;
    }
    if (!announcedLow.current || remaining % 10 === 0) {
      announcedLow.current = true;
      AccessibilityInfo.announceForAccessibility(counterText);
    }
  }, [counterText, draft, remaining]);

  const open = () => {
    setDraft(noteBody ?? "");
    setError(null);
  };
  const close = () => {
    setDraft(null);
    setError(null);
  };

  const save = () => {
    if (draft === null) {
      return;
    }
    setError(null);
    saveNote.mutate(
      { before: noteBody, text: draft },
      {
        onSuccess: (result) => (result.ok ? close() : setError(t("recipeJournal.noteSaveFailed"))),
        onError: () => setError(t("recipeJournal.noteSaveFailed")),
      },
    );
  };

  if (draft === null) {
    return noteBody === null ? (
      <View style={styles.inline}>
        <Button variant="secondary" onPress={open}>
          {t("recipeJournal.addNote")}
        </Button>
      </View>
    ) : (
      <View style={styles.section}>
        <Text variant="body">{noteBody}</Text>
        <View style={styles.inline}>
          <TextButton label={t("recipeJournal.editNote")} onPress={open} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <Text variant="label">{t("recipeJournal.noteLabel")}</Text>
      <TextInput
        accessibilityLabel={t("recipeJournal.noteLabel")}
        accessibilityHint={counterText}
        autoFocus
        multiline
        value={draft}
        maxLength={NOTE_BODY_MAX}
        onChangeText={(text) => setDraft(clampToLength(text, NOTE_BODY_MAX))}
        placeholderTextColor={theme.textMuted}
        style={[
          styles.noteInput,
          { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
        ]}
      />
      <Text variant="bodySmall" muted importantForAccessibility="no" accessible={false}>
        {counterText}
      </Text>
      {error && <ErrorText>{error}</ErrorText>}
      <View style={styles.buttons}>
        <Button onPress={save} disabled={saveNote.isPending}>
          {t("recipeJournal.save")}
        </Button>
        <Button variant="secondary" onPress={close}>
          {t("common.cancel")}
        </Button>
      </View>
    </View>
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
  const { t } = useTranslation();
  const router = useRouter();
  const locale = useActiveLocale();
  const logMake = useLogMake(recipeId);
  const removedState = useRemovedEntries<RestorableEntry>();
  const [logError, setLogError] = useState<string | null>(null);

  const log = () => {
    setLogError(null);
    const fail = (limit: boolean) =>
      setLogError(
        t(limit ? "recipeJournal.logLimit" : "recipeJournal.logFailed", { drink: drinkName }),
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
    <View style={styles.section}>
      <Button
        onPress={log}
        accessibilityLabel={t("recipeJournal.madeThisLabel", { drink: drinkName })}
      >
        {t("recipeJournal.madeThis")}
      </Button>
      {makeCount === 0 || lastMadeOn === null ? (
        <Text variant="body" muted>
          {t("recipeJournal.notMadeYet")}
        </Text>
      ) : (
        <Text variant="body">
          {t("recipeJournal.madeCount", {
            count: makeCount,
            value: formatNumber(makeCount, locale, 0),
            date: formatMadeOn(lastMadeOn, locale),
          })}
        </Text>
      )}
      {logError && <ErrorText>{logError}</ErrorText>}

      {items.length > 0 && (
        <View>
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
        </View>
      )}

      {makeCount >= 1 && (
        <View style={styles.inline}>
          <TextButton
            label={t("recipeJournal.seeAll")}
            onPress={() => router.push("/saved/made-it")}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: Spacing.three,
    padding: Spacing.four,
    borderWidth: 1,
    borderRadius: Radii.medium,
  },
  header: {
    gap: Spacing.half,
  },
  section: {
    gap: Spacing.two,
  },
  inline: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Spacing.three,
  },
  buttons: {
    flexDirection: "row",
    gap: Spacing.two,
  },
  noteInput: {
    minHeight: 112,
    borderWidth: 1,
    borderRadius: Radii.small,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: TypeScale.body.size,
    textAlignVertical: "top",
  },
  skeleton: {
    gap: Spacing.two,
  },
  skeletonLine: {
    height: 16,
    borderRadius: Radii.small,
  },
  skeletonButton: {
    height: 44,
    width: 128,
    borderRadius: Radii.medium,
  },
});
