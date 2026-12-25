import { useRef, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { randomUUID } from "expo-crypto";
import { useNavigation, useRouter } from "expo-router";
// Expo Router 57 runs its own copy of React Navigation; the hook must come
// from it, or it finds no navigation object (spec 0102 AC-2).
import { usePreventRemove } from "expo-router/react-navigation";
import { useTranslation } from "react-i18next";
import {
  buildMocktailVersion,
  editorStartOrigin,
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
  type EditorStart,
  type RecipeVersionDetail,
  type RecipeVersionError,
  type RecipeVersionOrigin,
  type VersionDraft,
  type VersionDraftLine,
  type VersionFieldError,
} from "@bartendingapp/shared";

import { BackButton, goBackOrHome } from "@/components/back-button";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useIngredientSearch } from "@/pantry/use-ingredient-search";
import { useRecipeDetail } from "@/recipes/use-recipe-detail";
import { useConfirmDeleteVersion } from "./version-header";
import { useRecipeVersion, useSaveRecipeVersion } from "./use-recipe-versions";

// Spec 0083 AC-1 to AC-5, AC-11, AC-12, AC-14, AC-18, matching web's
// version-editor-page-client.tsx. A new version loads the recipe and starts
// from it, from the mocktail version (AC-11), or from a Quick Build swap
// (AC-12). Edit loads the saved version, so it also works once the original
// is gone (AC-9).

export interface VersionEditorScreenProps {
  /** The recipe a new version starts from; null when editing from My versions. */
  recipeId: string | null;
  /** Edit a saved version instead of starting a new one. */
  editId: string | null;
  start: EditorStart;
}

/** What the form needs of the original. */
interface EditorContext {
  readonly recipeId: string | null;
  readonly recipeName: string;
  /** False once the original can't be opened; then the version opens standalone. */
  readonly originalOpenable: boolean;
}

export function VersionEditorScreen({ recipeId, editId, start }: VersionEditorScreenProps) {
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BackButton />
        <EditorBody recipeId={recipeId} editId={editId} start={start} />
      </ScrollView>
    </SafeAreaView>
  );
}

function EditorBody({ recipeId, editId, start }: VersionEditorScreenProps) {
  const { t } = useTranslation();
  const existing = useRecipeVersion(editId);
  const recipe = useRecipeDetail(recipeId ?? "", {
    enabled: editId === null && recipeId !== null,
  });
  // Bumped by Reload after a stale save (AC-18) to remount the form.
  const [formKey, setFormKey] = useState(0);

  if (editId === null && recipeId === null) {
    return <EmptyState title={t("recipeVersion.versionUnavailable")} />;
  }
  const failed = editId !== null ? existing.isError : recipe.isError;
  const pending = editId !== null ? existing.isPending : recipe.isPending;
  if (failed) {
    return (
      <EmptyState
        title={t("recipeVersion.editorLoadError")}
        action={
          <Button onPress={() => void (editId !== null ? existing.refetch() : recipe.refetch())}>
            {t("recipeVersion.retry")}
          </Button>
        }
      />
    );
  }
  if (pending) {
    return (
      <View style={styles.centered}>
        <Spinner label={t("recipeVersion.loading")} />
      </View>
    );
  }

  if (editId !== null) {
    const version = existing.data;
    if (!version) {
      return <EmptyState title={t("recipeVersion.versionUnavailable")} />;
    }
    return (
      <VersionForm
        key={`${version.updatedAt}-${formKey}`}
        context={{
          recipeId: version.recipeId,
          recipeName: version.originalDisplayName ?? version.originalName,
          originalOpenable: version.originalVisible && version.recipeId !== null,
        }}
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
    return <EmptyState title={t("recipeVersion.recipeUnavailable")} />;
  }
  const defaultName = t("recipeVersion.defaultName", { recipe: detail.name });
  const initial =
    start.kind === "mocktail"
      ? versionDraftFromMocktail(
          detail,
          buildMocktailVersion({ ingredients: detail.ingredients, picks: start.picks }),
          t("recipeVersion.defaultMocktailName", { recipe: detail.name }),
        )
      : start.kind === "swap"
        ? (versionDraftFromSwap(detail, start.swap, defaultName) ??
          versionDraftFromRecipe(detail, defaultName))
        : versionDraftFromRecipe(detail, defaultName);
  return (
    <VersionForm
      context={{ recipeId: detail.id, recipeName: detail.name, originalOpenable: true }}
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

const SUGGESTION_MIN_CHARS = 2;
const SUGGESTION_LIMIT = 6;

function VersionForm({ context, existing, initial, origin, onReload }: VersionFormProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const navigation = useNavigation();
  const [draft, setDraft] = useState<VersionDraft>(initial);
  const [baseline, setBaseline] = useState<VersionDraft>(initial);
  const [attempted, setAttempted] = useState(false);
  const [saveError, setSaveError] = useState<RecipeVersionError | null>(null);
  const [leaving, setLeaving] = useState(false);
  // One id per new version, kept across retries so a retried create never
  // makes a second row (save_recipe_version step 5).
  const createId = useRef<string>(randomUUID());
  const nextLineKey = useRef(0);
  const save = useSaveRecipeVersion();

  const [activeLine, setActiveLine] = useState<number | null>(null);
  const activeQuery = (activeLine === null ? "" : (draft.lines[activeLine]?.name ?? "")).trim();
  const { data: searched = [] } = useIngredientSearch(activeQuery, { includeStaples: true });
  const suggestions =
    activeQuery.length >= SUGGESTION_MIN_CHARS
      ? searched
          .filter((item) => item.name.toLowerCase() !== activeQuery.toLowerCase())
          .slice(0, SUGGESTION_LIMIT)
      : [];

  const dirty = !versionDraftsEqual(draft, baseline);
  // AC-2: leaving with unsaved changes asks first.
  usePreventRemove(dirty && !leaving, ({ data }) => {
    Alert.alert(t("recipeVersion.discardChanges"), undefined, [
      { text: t("recipeVersion.cancel"), style: "cancel" },
      {
        text: t("recipeVersion.discard"),
        style: "destructive",
        onPress: () => navigation.dispatch(data.action),
      },
    ]);
  });

  // Where the version shows: the recipe screen while the original can be
  // opened, else the standalone view (AC-9), or My versions after a delete.
  const showVersion = (versionId: string | null) => {
    if (context.originalOpenable && context.recipeId) {
      router.replace({
        pathname: "/recipe/[id]",
        params: versionId ? { id: context.recipeId, version: versionId } : { id: context.recipeId },
      });
      return;
    }
    if (versionId) {
      router.replace({ pathname: "/saved/versions/[id]", params: { id: versionId } });
    } else {
      router.replace("/saved/versions");
    }
  };

  const remove = useConfirmDeleteVersion(() => {
    setLeaving(true);
    showVersion(null);
  });

  const errors = validateVersionDraft(draft);
  const showError = (error: VersionFieldError | undefined): string | undefined =>
    error === undefined
      ? undefined
      : error === "too_long"
        ? t("recipeVersion.errorTooLong")
        : attempted
          ? t("recipeVersion.errorRequired")
          : undefined;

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
          showVersion(result.value.id);
        },
        onError: () => setSaveError("unknown"),
      },
    );
  };

  const saveErrorText = (() => {
    switch (saveError) {
      case null:
        return null;
      case "recipe_cap":
        return t("recipeVersion.recipeCap", { recipe: context.recipeName });
      case "total_cap":
        return t("recipeVersion.totalCap");
      case "stale":
        return t("recipeVersion.stale");
      case "recipe_not_found":
        return t("recipeVersion.recipeUnavailable");
      default:
        return t("recipeVersion.saveFailed");
    }
  })();

  return (
    <View style={styles.form}>
      <View style={styles.titleBlock}>
        <Text variant="display" accessibilityRole="header">
          {existing ? t("recipeVersion.editTitle") : t("recipeVersion.createTitle")}
        </Text>
        <Text variant="body" muted>
          {t("recipeVersion.basedOn", { recipe: context.recipeName })}
        </Text>
      </View>

      <Input
        label={t("recipeVersion.nameLabel")}
        value={draft.name}
        onChangeText={(name) => setDraft((current) => ({ ...current, name }))}
        error={showError(errors.name)}
        maxLength={Math.max(VERSION_NAME_MAX, draft.name.length)}
        autoCorrect={false}
      />

      <View style={styles.lines}>
        <Text variant="label" accessibilityRole="header">
          {t("recipeVersion.linesLegend")}
        </Text>
        {draft.lines.map((line, index) => {
          const lineErrors = errors.lineErrors[index] ?? {};
          const label = line.name.trim() || t("recipeVersion.lineNumber", { number: index + 1 });
          return (
            <Card key={line.key} style={styles.line}>
              <Input
                label={t("recipeVersion.lineNameLabel", { number: index + 1 })}
                value={line.name}
                onFocus={() => setActiveLine(index)}
                onChangeText={(name) =>
                  updateLine(index, (current) => withTypedLineName(current, name, suggestions))
                }
                error={showError(lineErrors.name)}
                maxLength={Math.max(VERSION_LINE_NAME_MAX, line.name.length)}
                autoCorrect={false}
              />
              {activeLine === index && suggestions.length > 0 && (
                <View
                  style={[
                    styles.suggestions,
                    { borderColor: theme.border, backgroundColor: theme.surface },
                  ]}
                >
                  {suggestions.map((suggestion) => (
                    <Pressable
                      key={suggestion.id}
                      accessibilityRole="button"
                      style={styles.suggestion}
                      onPress={() =>
                        updateLine(index, (current) =>
                          withTypedLineName(current, suggestion.name, [suggestion]),
                        )
                      }
                    >
                      <Text variant="body">{suggestion.name}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              <Input
                label={t("recipeVersion.measureLabel", { number: index + 1 })}
                value={line.measure}
                onChangeText={(measure) =>
                  updateLine(index, (current) => ({ ...current, measure }))
                }
                error={showError(lineErrors.measure)}
                maxLength={Math.max(VERSION_MEASURE_MAX, line.measure.length)}
                autoCorrect={false}
              />
              {line.ingredientId === null && line.name.trim().length > 0 && (
                <Text variant="bodySmall" muted>
                  {t("recipeVersion.freeTextHint")}
                </Text>
              )}
              <View style={styles.lineActions}>
                <Button
                  variant="secondary"
                  accessibilityLabel={t("recipeVersion.moveUp", { ingredient: label })}
                  disabled={index === 0}
                  onPress={() =>
                    setDraft((current) => ({
                      ...current,
                      lines: moveDraftLine(current.lines, index, -1),
                    }))
                  }
                >
                  ↑
                </Button>
                <Button
                  variant="secondary"
                  accessibilityLabel={t("recipeVersion.moveDown", { ingredient: label })}
                  disabled={index === draft.lines.length - 1}
                  onPress={() =>
                    setDraft((current) => ({
                      ...current,
                      lines: moveDraftLine(current.lines, index, 1),
                    }))
                  }
                >
                  ↓
                </Button>
                <Button
                  variant="secondary"
                  accessibilityLabel={t("recipeVersion.removeLine", { ingredient: label })}
                  disabled={draft.lines.length === 1}
                  onPress={() =>
                    setDraft((current) => ({
                      ...current,
                      lines: current.lines.filter((_, i) => i !== index),
                    }))
                  }
                >
                  {t("recipeVersion.remove")}
                </Button>
              </View>
            </Card>
          );
        })}
        {errors.lines && (attempted || errors.lines === "too_many") && (
          <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
            {errors.lines === "too_many"
              ? t("recipeVersion.tooManyLines", { max: VERSION_LINES_MAX })
              : t("recipeVersion.errorRequired")}
          </Text>
        )}
        <View style={styles.row}>
          <Button
            variant="secondary"
            disabled={draft.lines.length >= VERSION_LINES_MAX}
            onPress={() => {
              nextLineKey.current += 1;
              const key = `new-${nextLineKey.current}`;
              setDraft((current) => ({
                ...current,
                lines: [...current.lines, { key, ingredientId: null, name: "", measure: "" }],
              }));
            }}
          >
            {t("recipeVersion.addLine")}
          </Button>
        </View>
      </View>

      <Input
        label={t("recipeVersion.instructionsLabel")}
        value={draft.instructions}
        onChangeText={(instructions) => setDraft((current) => ({ ...current, instructions }))}
        error={showError(errors.instructions)}
        maxLength={Math.max(VERSION_INSTRUCTIONS_MAX, draft.instructions.length)}
        multiline
        style={styles.instructions}
      />

      {saveErrorText && (
        <View style={styles.row} accessibilityLiveRegion="polite">
          <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
            {saveErrorText}
          </Text>
          {saveError === "stale" && (
            <Button variant="secondary" onPress={() => void onReload()}>
              {t("recipeVersion.reload")}
            </Button>
          )}
        </View>
      )}
      {remove.failed && (
        <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
          {t("recipeVersion.deleteFailed")}
        </Text>
      )}

      <View style={styles.row}>
        <Button onPress={onSave} disabled={save.isPending}>
          {save.isPending ? t("recipeVersion.saving") : t("recipeVersion.save")}
        </Button>
        <Button variant="secondary" onPress={goBackOrHome}>
          {t("recipeVersion.cancel")}
        </Button>
        {existing && (
          <Button
            variant="secondary"
            onPress={() => remove.confirmDelete(existing, existing.recipeId)}
            disabled={remove.pending}
          >
            {t("recipeVersion.delete")}
          </Button>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    gap: Spacing.four,
    padding: Spacing.four,
  },
  centered: {
    alignItems: "center",
    paddingVertical: Spacing.six,
  },
  form: {
    gap: Spacing.four,
  },
  titleBlock: {
    gap: Spacing.one,
  },
  lines: {
    gap: Spacing.three,
  },
  line: {
    gap: Spacing.two,
  },
  lineActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Spacing.two,
  },
  suggestions: {
    borderWidth: 1,
    borderRadius: Radii.small,
  },
  suggestion: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: Spacing.three,
  },
  instructions: {
    minHeight: 140,
    textAlignVertical: "top",
  },
});
