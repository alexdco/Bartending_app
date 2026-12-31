import { memo, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type ListRenderItemInfo,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import ReorderableList, {
  useReorderableDrag,
  type ReorderableListReorderEvent,
} from "react-native-reorderable-list";
import { SafeAreaView } from "react-native-safe-area-context";
import { SymbolView } from "expo-symbols";
import {
  buildCollectionReorderedEvent,
  recipeImageUrl,
  type RecipeSearchResult,
} from "@bartendingapp/shared";

import { BackButton } from "@/components/back-button";
import { track } from "@/analytics/posthog-client";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { RecipeImage } from "@/recipes/recipe-image";
import {
  useCollectionOrder,
  useCollectionReorder,
  type ReorderMethod,
} from "./use-collection-reorder";

// Spec 0112 AC-3 to AC-6: Reorder mode on mobile. Every visible drink as a
// compact row; pressing the handle starts a drag at once (autoscroll near the
// list's edges comes from the library). Screen reader users get Move up, Move
// down, and Move to top as actions on the row. Each move saves right away and
// is announced once. In this mode the list is the screen's scroller (a
// vertical virtualized list must not sit inside a ScrollView), so the header
// rides in ListHeaderComponent. The list gets its own gesture root, since the
// app root has none.

type RowAction = "moveUp" | "moveDown" | "moveToTop";

interface HeldOrder {
  readonly base: readonly RecipeSearchResult[] | undefined;
  readonly list: RecipeSearchResult[];
}

export function CollectionReorderList({
  id,
  name,
  onDone,
}: {
  id: string;
  name: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const order = useCollectionOrder(id);
  const reorder = useCollectionReorder(id);
  // The new order is shown from the move itself, so a dropped row never
  // waits a tick for the query cache to tell React. Once the cache data
  // changes, it wins again.
  const [held, setHeld] = useState<HeldOrder | null>(null);
  const recipes = useMemo(
    () => (held !== null && held.base === order.data ? held.list : (order.data ?? [])),
    [held, order.data],
  );

  // AC-5, AC-6: the failure line is not a live region on native, so it is
  // announced too.
  useEffect(() => {
    if (reorder.failedDrink !== null) {
      AccessibilityInfo.announceForAccessibility(
        t("saved.moveFailed", { drink: reorder.failedDrink }),
      );
    }
  }, [reorder.failedDrink, t]);

  const moveTo = (recipe: RecipeSearchResult, toIndex: number, method: ReorderMethod) => {
    const next = reorder.move(recipe.id, toIndex, method);
    if (next !== null) {
      setHeld({ base: order.data, list: [...next] });
      const position = next.findIndex((item) => item.id === recipe.id) + 1;
      AccessibilityInfo.announceForAccessibility(
        t("saved.moved", { drink: recipe.name, position, total: next.length }),
      );
    }
  };

  // A drop back where it started sends nothing (AC-4).
  const handleReorder = ({ from, to }: ReorderableListReorderEvent) => {
    const recipe = recipes[from];
    if (from !== to && recipe !== undefined) {
      moveTo(recipe, to, "drag");
    }
  };

  // Screen reader actions count as buttons (AC-11).
  const handleAction = (recipe: RecipeSearchResult, index: number, action: RowAction) => {
    const toIndex = { moveUp: index - 1, moveDown: index + 1, moveToTop: 0 }[action];
    moveTo(recipe, toIndex, "buttons");
  };

  const handleDone = () => {
    reorder.writeOrderToCardView();
    // AC-11: Done only, never Back, and only after a saved move. Done is
    // disabled while a move is saving, so the counts are final here.
    const event = buildCollectionReorderedEvent(reorder.savedMoves);
    if (event !== null) {
      track(event.name, event.properties);
    }
    onDone();
  };

  const header = (
    <View style={styles.header}>
      <BackButton />
      <Text variant="display" accessibilityRole="header">
        {name}
      </Text>
      <View style={styles.toolbar}>
        <Text variant="bodySmall" muted style={styles.intro}>
          {t("saved.reorderIntro")}
        </Text>
        {reorder.isSaving && <Spinner label={t("saved.savingOrder")} />}
        <Button
          onPress={handleDone}
          disabled={reorder.isSaving}
          accessibilityState={{ disabled: reorder.isSaving, busy: reorder.isSaving }}
        >
          {reorder.isSaving ? t("saved.savingOrder") : t("saved.done")}
        </Button>
      </View>
      {reorder.failedDrink !== null && (
        <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
          {t("saved.moveFailed", { drink: reorder.failedDrink })}
        </Text>
      )}
    </View>
  );

  const renderItem = ({ item, index }: ListRenderItemInfo<RecipeSearchResult>) => (
    <ReorderRow
      recipe={item}
      index={index}
      total={recipes.length}
      onAction={(action) => handleAction(item, index, action)}
    />
  );

  let body: ReactNode;
  if (order.error) {
    body = (
      <StaticBody header={header}>
        <EmptyState
          title={t("common.somethingWentWrong")}
          description={t("saved.collectionLoadError")}
          action={<Button onPress={() => order.refetch()}>{t("common.retry")}</Button>}
        />
      </StaticBody>
    );
  } else if (order.isPending) {
    body = (
      <StaticBody header={header}>
        <View style={styles.centered}>
          <Spinner label={t("saved.loading")} />
        </View>
      </StaticBody>
    );
  } else {
    body = (
      <ReorderableList
        data={recipes}
        keyExtractor={(recipe) => recipe.id}
        renderItem={renderItem}
        onReorder={handleReorder}
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      />
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <GestureHandlerRootView style={styles.container}>{body}</GestureHandlerRootView>
    </SafeAreaView>
  );
}

function StaticBody({ header, children }: { header: ReactNode; children: ReactNode }) {
  return (
    <ScrollView contentContainerStyle={[styles.content, styles.staticContent]}>
      {header}
      {children}
    </ScrollView>
  );
}

const ReorderRow = memo(function ReorderRow({
  recipe,
  index,
  total,
  onAction,
}: {
  recipe: RecipeSearchResult;
  index: number;
  total: number;
  onAction: (action: RowAction) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const drag = useReorderableDrag();
  // Only the actions that apply (AC-5).
  const actions = [
    ...(index > 0
      ? [
          { name: "moveUp", label: t("saved.moveUp") },
          { name: "moveToTop", label: t("saved.moveToTop") },
        ]
      : []),
    ...(index < total - 1 ? [{ name: "moveDown", label: t("saved.moveDown") }] : []),
  ];

  const handleAction = (event: AccessibilityActionEvent) => {
    const action = event.nativeEvent.actionName;
    if (action === "moveUp" || action === "moveDown" || action === "moveToTop") {
      onAction(action);
    }
  };

  return (
    <View
      accessible
      accessibilityLabel={t("saved.reorderHandleLabel", { drink: recipe.name })}
      accessibilityActions={actions}
      onAccessibilityAction={handleAction}
      style={[styles.row, { borderColor: theme.border, backgroundColor: theme.surface }]}
    >
      <Pressable
        onPressIn={drag}
        hitSlop={8}
        style={styles.handle}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <SymbolView
          name={{ ios: "line.3.horizontal", android: "drag_indicator", web: "drag_indicator" }}
          size={22}
          tintColor={theme.textMuted}
        />
      </Pressable>
      <View style={styles.thumb}>
        <RecipeImage uri={recipeImageUrl(recipe.imageUrl, "card")} style={styles.thumb} />
      </View>
      <Text variant="body" numberOfLines={1} style={styles.name}>
        {recipe.name}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: Spacing.four,
  },
  staticContent: {
    gap: Spacing.four,
  },
  header: {
    gap: Spacing.three,
    marginBottom: Spacing.four,
  },
  toolbar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Spacing.three,
  },
  intro: {
    flex: 1,
    minWidth: 160,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
    borderWidth: 1,
    borderRadius: Radii.medium,
    paddingVertical: Spacing.two,
    paddingRight: Spacing.three,
    marginBottom: Spacing.two,
  },
  handle: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  thumb: {
    width: 48,
    height: 48,
    borderRadius: Radii.small,
    overflow: "hidden",
  },
  name: {
    flex: 1,
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.four,
  },
});
