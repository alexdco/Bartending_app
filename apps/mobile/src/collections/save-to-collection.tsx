import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SymbolView } from "expo-symbols";
import {
  COLLECTION_RECIPE_LIMIT,
  formatNumber,
  type CollectionRecipeAddedSource,
  type CollectionResult,
} from "@bartendingapp/shared";

import { Button } from "@/components/button";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { CollectionNameForm } from "./collection-name-form";
import {
  useCollectionIdsForRecipe,
  useCollections,
  useCreateCollection,
  useToggleCollectionRecipe,
} from "./use-collections";

// Spec 0073 AC-4 and AC-15: the "Save to collection" icon on the recipe hero
// and its chooser, mirroring web. The list order is taken when the chooser
// opens and frozen until it closes, so ticks never reorder it. Each tick
// writes at once with an optimistic update; a failure reverts it. Like Add to
// party, the recipe screen is hidden in mocktails only mode for a drink that
// isn't mocktail safe (spec 0063).

interface ChooserRow {
  readonly id: string;
  readonly name: string;
}

export function SaveToCollection({
  recipeId,
  recipeName,
  disabled = false,
}: {
  recipeId: string;
  recipeName: string;
  /** Spec 0114 AC-9: offline the icon is disabled and named "Unavailable offline". */
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const [open, setOpen] = useState(false);
  // Fetched only once the chooser first opens, so a recipe view costs nothing.
  const [requested, setRequested] = useState(false);
  const [rows, setRows] = useState<readonly ChooserRow[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const collections = useCollections({ enabled: requested });
  const ticks = useCollectionIdsForRecipe(recipeId, requested);
  const createCollection = useCreateCollection();
  const toggle = useToggleCollectionRecipe(recipeId);

  // Freeze the order once a settled list is in hand for this opening
  // (state adjusted while rendering, so no extra effect pass).
  if (open && rows === null && collections.data && !collections.isFetching) {
    setRows(collections.data.map(({ id, name }) => ({ id, name })));
  }

  const openChooser = () => {
    setRequested(true);
    setRows(null);
    setCreating(false);
    setMessage(null);
    setOpen(true);
  };

  const closeChooser = () => setOpen(false);

  const ticked = new Set(ticks.data ?? []);

  const write = async (
    row: ChooserRow,
    add: boolean,
    source: CollectionRecipeAddedSource = "recipe_page",
  ) => {
    try {
      return await toggle.mutateAsync({ collectionId: row.id, add, source });
    } catch (cause) {
      console.error("Collection tick failed", cause);
      return { ok: false, error: "unknown" } as const;
    }
  };

  const handleTick = async (row: ChooserRow, add: boolean) => {
    setMessage(null);
    const result = await write(row, add);
    if (!result.ok) {
      setMessage(
        result.error === "collection_recipe_limit"
          ? t("saved.collectionFull", {
              name: row.name,
              max: formatNumber(COLLECTION_RECIPE_LIMIT, locale, 0),
            })
          : t("saved.updateFailed", { name: row.name }),
      );
    }
  };

  // AC-4: create, then add this drink, in one step. A failed add keeps the
  // new collection, shown unticked, with its own message.
  const handleCreate = async (name: string): Promise<CollectionResult<unknown>> => {
    setMessage(null);
    const created = await createCollection.mutateAsync(name);
    if (!created.ok) {
      return created;
    }
    const row = { id: created.value.id, name: created.value.name };
    setRows((current) => [row, ...(current ?? [])]);
    setCreating(false);
    const added = await write(row, true, "new_in_chooser");
    if (!added.ok) {
      setMessage(t("saved.createdNotAdded", { name: row.name }));
    }
    return created;
  };

  const loadFailed = collections.isError || ticks.isError;
  const loading = rows === null || ticks.isPending;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          disabled
            ? t("offline.unavailable")
            : t("saved.saveToCollectionLabel", { name: recipeName })
        }
        accessibilityState={{ disabled }}
        disabled={disabled}
        hitSlop={8}
        onPress={openChooser}
        style={(state) => [
          styles.iconButton,
          {
            backgroundColor: theme.surface,
            opacity: disabled ? 0.5 : state.pressed ? 0.85 : 1,
          },
        ]}
      >
        <SymbolView
          name={{ ios: "text.badge.plus", android: "playlist_add", web: "playlist_add" }}
          size={20}
          tintColor={theme.text}
        />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={closeChooser}>
        <Pressable style={styles.overlay} onPress={closeChooser}>
          <Pressable
            style={[styles.sheet, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={() => undefined}
          >
            <Text variant="heading" accessibilityRole="header">
              {t("saved.saveToCollection")}
            </Text>

            {loadFailed ? (
              <View style={styles.group}>
                <Text variant="bodySmall" style={{ color: theme.danger }}>
                  {t("saved.loadError")}
                </Text>
                <Button
                  variant="secondary"
                  onPress={() => {
                    setRows(null);
                    void collections.refetch();
                    void ticks.refetch();
                  }}
                >
                  {t("saved.retry")}
                </Button>
              </View>
            ) : loading ? (
              <View style={styles.centered}>
                <Spinner label={t("saved.loading")} />
              </View>
            ) : (
              <ScrollView style={styles.options} keyboardShouldPersistTaps="handled">
                {rows.map((row) => {
                  const checked = ticked.has(row.id);
                  return (
                    <Pressable
                      key={row.id}
                      accessibilityRole="checkbox"
                      accessibilityLabel={row.name}
                      accessibilityState={{ checked }}
                      onPress={() => void handleTick(row, !checked)}
                      style={styles.option}
                    >
                      <SymbolView
                        name={
                          checked
                            ? {
                                ios: "checkmark.square.fill",
                                android: "check_box",
                                web: "check_box",
                              }
                            : {
                                ios: "square",
                                android: "check_box_outline_blank",
                                web: "check_box_outline_blank",
                              }
                        }
                        size={22}
                        tintColor={checked ? theme.accent : theme.textMuted}
                      />
                      <Text variant="label" style={styles.optionName}>
                        {row.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            {message !== null && (
              <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
                {message}
              </Text>
            )}

            {creating ? (
              <CollectionNameForm
                submitLabel={t("saved.create")}
                failedMessage={t("saved.createFailed")}
                onCancel={() => setCreating(false)}
                onSubmit={handleCreate}
              />
            ) : (
              <View style={styles.footer}>
                <Button variant="secondary" disabled={loading} onPress={() => setCreating(true)}>
                  {t("saved.newCollection")}
                </Button>
                <Button onPress={closeChooser}>{t("saved.done")}</Button>
              </View>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  overlay: {
    flex: 1,
    justifyContent: "center",
    padding: Spacing.four,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
  },
  sheet: {
    gap: Spacing.three,
    borderWidth: 1,
    borderRadius: Radii.large,
    padding: Spacing.four,
    maxHeight: "80%",
  },
  options: {
    flexGrow: 0,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
    minHeight: 44,
    paddingVertical: Spacing.two,
  },
  optionName: {
    flexShrink: 1,
  },
  group: {
    gap: Spacing.two,
    alignItems: "flex-start",
  },
  footer: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  centered: {
    alignItems: "center",
    paddingVertical: Spacing.two,
  },
});
