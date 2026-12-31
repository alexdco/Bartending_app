import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { RecipeSearchResult } from "@bartendingapp/shared";

import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { goToTab } from "@/navigation/go-to-tab";
import { RecipeCard } from "@/recipes/recipe-card";
import { CollectionNameForm } from "./collection-name-form";
import { CollectionReorderList } from "./collection-reorder-list";
import { CollectionSharing } from "./collection-sharing";
import {
  useCollection,
  useCollectionRecipes,
  useDeleteCollection,
  useRemoveCollectionRecipe,
  useRenameCollection,
} from "./use-collections";

// Spec 0073 AC-3, AC-5, AC-7: one collection's drinks in the owner's order
// (spec 0112), with rename, delete, remove, and sharing for the owner. An id
// that isn't one of the user's collections shows "not available" with a way
// to Saved. Spec 0112 AC-3: Reorder swaps the whole screen for Reorder mode,
// which hides rename, delete, sharing, and Remove.

export function CollectionScreen({ id }: { id: string }) {
  const { t } = useTranslation();
  const collection = useCollection(id);

  // A failed background refetch (say, offline after a move) keeps the data,
  // so Reorder mode and the card view stay up; only a first load error
  // replaces the screen.
  if (collection.error && collection.data === undefined) {
    return (
      <Shell>
        <EmptyState
          title={t("common.somethingWentWrong")}
          description={t("saved.collectionLoadError")}
          action={<Button onPress={() => collection.refetch()}>{t("common.retry")}</Button>}
        />
      </Shell>
    );
  }

  if (collection.isPending) {
    return (
      <Shell>
        <View style={styles.centered}>
          <Spinner label={t("saved.loading")} />
        </View>
      </Shell>
    );
  }

  if (collection.data === null) {
    return (
      <Shell>
        <EmptyState
          title={t("saved.notAvailable")}
          action={<Button onPress={() => goToTab("/saved")}>{t("saved.goToSaved")}</Button>}
        />
      </Shell>
    );
  }

  return (
    <CollectionView id={id} name={collection.data.name} shareToken={collection.data.shareToken} />
  );
}

function Shell({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BackButton />
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

function CollectionView({
  id,
  name,
  shareToken,
}: {
  id: string;
  name: string;
  shareToken: string | null;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const rename = useRenameCollection(id);
  const remove = useDeleteCollection(id);
  const [renaming, setRenaming] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [reordering, setReordering] = useState(false);

  const deleteNow = async () => {
    setDeleteFailed(false);
    try {
      const result = await remove.mutateAsync();
      if (result.ok) {
        goToTab("/saved");
      } else {
        setDeleteFailed(true);
      }
    } catch (cause) {
      console.error("Collection delete failed", cause);
      setDeleteFailed(true);
    }
  };

  const handleDelete = () => {
    Alert.alert(t("saved.delete"), t("saved.confirmDelete", { name }), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("saved.delete"), style: "destructive", onPress: () => void deleteNow() },
    ]);
  };

  if (reordering) {
    return <CollectionReorderList id={id} name={name} onDone={() => setReordering(false)} />;
  }

  return (
    <Shell>
      {renaming ? (
        <Card style={styles.form}>
          <Text variant="heading" accessibilityRole="header">
            {t("saved.rename")}
          </Text>
          <CollectionNameForm
            initialName={name}
            submitLabel={t("saved.save")}
            failedMessage={t("saved.renameFailed", { name })}
            onCancel={() => setRenaming(false)}
            onSubmit={async (next) => {
              const result = await rename.mutateAsync(next);
              if (result.ok) {
                setRenaming(false);
              }
              return result;
            }}
          />
        </Card>
      ) : (
        <View style={styles.titleBlock}>
          <Text variant="display" accessibilityRole="header">
            {name}
          </Text>
          <View style={styles.actions}>
            <Button variant="secondary" onPress={() => setRenaming(true)}>
              {t("saved.rename")}
            </Button>
            <Button variant="secondary" disabled={remove.isPending} onPress={handleDelete}>
              {t("saved.delete")}
            </Button>
          </View>
        </View>
      )}

      {deleteFailed && (
        <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
          {t("saved.deleteFailed", { name })}
        </Text>
      )}

      <CollectionSharing id={id} name={name} shareToken={shareToken} />

      <CollectionRecipes id={id} onReorder={() => setReordering(true)} />
    </Shell>
  );
}

function CollectionRecipes({ id, onReorder }: { id: string; onReorder: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { data, error, isPending, isFetchingNextPage, hasNextPage, fetchNextPage, refetch } =
    useCollectionRecipes(id);
  const removeRecipe = useRemoveCollectionRecipe(id);
  const [removeFailed, setRemoveFailed] = useState<string | null>(null);

  const recipes = useMemo(() => data?.pages.flat() ?? [], [data]);

  const handleRemove = (recipe: RecipeSearchResult) => {
    setRemoveFailed(null);
    removeRecipe.mutate(recipe, {
      onSuccess: (result) => {
        if (!result.ok) setRemoveFailed(recipe.name);
      },
      onError: () => setRemoveFailed(recipe.name),
    });
  };

  if (error) {
    return (
      <EmptyState
        title={t("common.somethingWentWrong")}
        description={t("saved.collectionLoadError")}
        action={<Button onPress={() => refetch()}>{t("common.retry")}</Button>}
      />
    );
  }

  if (isPending) {
    return (
      <View style={styles.centered}>
        <Spinner label={t("saved.loading")} />
      </View>
    );
  }

  return (
    <View style={styles.recipes}>
      {removeFailed !== null && (
        <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
          {t("saved.removeFailed", { drink: removeFailed })}
        </Text>
      )}
      {recipes.length === 0 ? (
        <EmptyState title={t("saved.collectionEmpty")} />
      ) : (
        <>
          {recipes.length >= 2 && (
            <View style={styles.actions}>
              <Button variant="secondary" onPress={onReorder}>
                {t("saved.reorder")}
              </Button>
            </View>
          )}
          <View style={styles.grid}>
            {recipes.map((recipe) => (
              <View key={recipe.id} style={styles.gridItem}>
                <RecipeCard recipe={recipe} />
                <Button
                  variant="secondary"
                  accessibilityLabel={t("saved.removeLabel", { drink: recipe.name })}
                  onPress={() => handleRemove(recipe)}
                >
                  {t("saved.remove")}
                </Button>
              </View>
            ))}
          </View>
          {hasNextPage && (
            <View style={styles.centered}>
              {isFetchingNextPage ? (
                <Spinner label={t("saved.loadingMore")} />
              ) : (
                <Button variant="secondary" onPress={() => fetchNextPage()}>
                  {t("saved.loadMore")}
                </Button>
              )}
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: Spacing.four,
    gap: Spacing.four,
  },
  titleBlock: {
    gap: Spacing.three,
  },
  form: {
    gap: Spacing.three,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  recipes: {
    gap: Spacing.three,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.three,
  },
  gridItem: {
    width: "47%",
    gap: Spacing.one,
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.four,
  },
});
