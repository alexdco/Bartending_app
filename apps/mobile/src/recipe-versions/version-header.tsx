import { Alert, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { editorStartQuery, type EditorStart, type RecipeVersion } from "@bartendingapp/shared";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useRecipeVersionSelection } from "./recipe-version-context";
import { useAcknowledgeRecipeVersionOriginal, useDeleteRecipeVersion } from "./use-recipe-versions";
import { VersionSubmissionStatus, VersionSubmitAction } from "./version-submit";

// Spec 0083, matching web's version-header.tsx: the selected version's
// header (AC-6, AC-8, AC-14, AC-15, AC-16), the Removed list, and the entry
// points that open the editor (AC-1, AC-11, AC-12).

/** Confirms, then deletes (AC-14). `onDone` runs once the version is gone. */
export function useConfirmDeleteVersion(onDone: () => void) {
  const { t } = useTranslation();
  const remove = useDeleteRecipeVersion();

  /** `recipeId`: the original's id, null once it is gone; analytics only (AC-22). */
  const confirmDelete = (version: Pick<RecipeVersion, "id" | "name">, recipeId: string | null) => {
    Alert.alert(
      t("recipeVersion.delete"),
      t("recipeVersion.deleteConfirm", { name: version.name }),
      [
        { text: t("recipeVersion.cancel"), style: "cancel" },
        {
          text: t("recipeVersion.delete"),
          style: "destructive",
          onPress: () =>
            remove.mutate(
              { id: version.id, recipeId },
              {
                onSuccess: (result) => {
                  // Already gone counts as done.
                  if (result.ok || result.error === "not_found") {
                    onDone();
                  }
                },
              },
            ),
        },
      ],
    );
  };
  const failed =
    remove.isError ||
    (remove.data !== undefined && !remove.data.ok && remove.data.error !== "not_found");

  return { confirmDelete, pending: remove.isPending, failed };
}

export interface VersionHeaderProps {
  version: RecipeVersion;
  recipeId: string;
  recipeName: string;
}

export function VersionHeader({ version, recipeId, recipeName }: VersionHeaderProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const selection = useRecipeVersionSelection();
  const acknowledge = useAcknowledgeRecipeVersionOriginal();
  const remove = useConfirmDeleteVersion(() => selection?.select(null));

  return (
    <Card style={styles.header}>
      <Text variant="subheading" accessibilityRole="header">
        {t("recipeVersion.yourVersionOf", { recipe: recipeName })}
      </Text>
      <View style={styles.actions}>
        <Button
          variant="secondary"
          onPress={() =>
            router.push({
              pathname: "/recipe/[id]/my-version",
              params: { id: recipeId, edit: version.id },
            })
          }
        >
          {t("recipeVersion.edit")}
        </Button>
        <Button
          variant="secondary"
          onPress={() => remove.confirmDelete(version, recipeId)}
          disabled={remove.pending}
        >
          {t("recipeVersion.delete")}
        </Button>
        <VersionSubmitAction
          versionId={version.id}
          recipeId={recipeId}
          submission={version.submission}
        />
      </View>
      <VersionSubmissionStatus submission={version.submission} />
      {remove.failed && (
        <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
          {t("recipeVersion.deleteFailed")}
        </Text>
      )}
      {version.originalChanged && (
        <View
          style={[styles.notice, { backgroundColor: theme.surfaceSelected }]}
          accessibilityLiveRegion="polite"
        >
          <Text variant="bodySmall">{t("recipeVersion.originalChanged")}</Text>
          <View style={styles.actions}>
            <Button variant="secondary" onPress={() => selection?.select(null)}>
              {t("recipeVersion.viewOriginal")}
            </Button>
            <Button
              variant="secondary"
              onPress={() => acknowledge.mutate(version.id)}
              disabled={acknowledge.isPending}
            >
              {t("recipeVersion.dismiss")}
            </Button>
          </View>
        </View>
      )}
    </Card>
  );
}

/** AC-6, AC-23: "Removed: {ingredient}" in text, not color alone. */
export function RemovedLines({ names }: { names: readonly string[] }) {
  const { t } = useTranslation();
  if (names.length === 0) {
    return null;
  }
  return (
    <View style={styles.removed}>
      {names.map((name, index) => (
        <Text key={`${index}-${name}`} variant="bodySmall" muted>
          {t("recipeVersion.removed", { ingredient: name })}
        </Text>
      ))}
    </View>
  );
}

/** AC-1: opens the editor prefilled from the recipe. */
export function MakeMyVersionButton({ recipeId }: { recipeId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Button
      variant="secondary"
      onPress={() => router.push({ pathname: "/recipe/[id]/my-version", params: { id: recipeId } })}
    >
      {t("recipeVersion.makeMyVersion")}
    </Button>
  );
}

/** AC-11, AC-12: "Save as my version" from the mocktail switch or a swap. */
export function SaveAsVersionButton({
  recipeId,
  start,
  accessibilityLabel,
}: {
  recipeId: string;
  start: EditorStart;
  accessibilityLabel?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Button
      variant="secondary"
      accessibilityLabel={accessibilityLabel}
      onPress={() =>
        router.push({
          pathname: "/recipe/[id]/my-version",
          params: { id: recipeId, ...editorStartQuery(start) },
        })
      }
    >
      {t("recipeVersion.saveAsMyVersion")}
    </Button>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: Spacing.two,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  notice: {
    gap: Spacing.two,
    borderRadius: Radii.medium,
    padding: Spacing.three,
  },
  removed: {
    gap: Spacing.half,
  },
});
