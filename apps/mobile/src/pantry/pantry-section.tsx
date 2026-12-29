import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, FlatList, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { localToday } from "@bartendingapp/shared";

import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { useTabBarSpace } from "@/components/tab-bar-space";
import { Text } from "@/components/text";
import { Colors, Radii, Spacing, panelBackground } from "@/constants/theme";
import { InverseSurface, useTheme, useThemeName } from "@/hooks/use-theme";
import { useIngredientSearch } from "@/pantry/use-ingredient-search";
import { usePantry } from "@/pantry/use-pantry";
import { useAddPantryItem, useRemovePantryItem } from "@/pantry/use-pantry-mutations";
import { UnlockIngredientsSection } from "@/pantry/unlock-ingredients-section";
import {
  clearIfHidden,
  UnlockStatusLine,
  useUnlockStatusText,
  type UnlockStatus,
} from "@/pantry/unlock-status-line";
import { useMocktailsQuery } from "@/mocktails/mocktails-context";
import type { PantryTab } from "@/navigation/my-bar-section";
import { MyGearSection } from "@/pantry/my-gear-section";
import { HomemadeSyrupTracker } from "@/pantry/homemade-syrup-tracker";
import { SyrupWarningBanner } from "@/pantry/syrup-warning-banner";
import { useSyrupWarningShown } from "@/pantry/use-syrup-warning-shown";

const DEBOUNCE_MS = 300;

/**
 * The moss green empty state panel in light (Emerald Speakeasy). Mobile dark
 * had no panel here, so it renders the empty state as before.
 */
function PantryEmptyPanel({ children }: { children: ReactNode }) {
  const themeName = useThemeName();
  const background = panelBackground(themeName, "empty");
  if (background === null) {
    return <>{children}</>;
  }
  return (
    <View style={[styles.emptyPanel, { backgroundColor: background }]}>
      <InverseSurface>{children}</InverseSurface>
    </View>
  );
}

/**
 * The Pantry section of My bar. Bottles, My gear and Buy next each have a tab
 * (spec 0108 AC-3), picked by the screen.
 */
export function PantrySection({ tab }: { readonly tab: PantryTab }) {
  const theme = useTheme();
  const tabBarSpace = useTabBarSpace();
  // Light: the pale sage link on the moss panel. Dark: the link as it was.
  const isLight = useThemeName() === "light";
  const starterKitLinkColor = isLight ? Colors.light.inverseAccent : theme.accent;
  // The dark accent is too dim for a link on the dark page background.
  const pageLinkColor = isLight ? theme.accent : theme.inverseAccent;
  const [inputValue, setInputValue] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  // Spec 0070 AC-7, spec 0093 AC-3: lives outside the section so it survives
  // the last row leaving.
  const [unlockStatus, setUnlockStatus] = useState<UnlockStatus | null>(null);
  const statusText = useUnlockStatusText();
  const { t } = useTranslation();
  const router = useRouter();

  // Spec 0093 AC-3: a mocktails mode or filter change clears the line, so an
  // alcoholic name never stays on screen in the mode. Adjusted during render,
  // the way the section closes its hidden list.
  const { mocktailsOnly } = useMocktailsQuery();
  const [statusMocktailsOnly, setStatusMocktailsOnly] = useState(mocktailsOnly);
  if (statusMocktailsOnly !== mocktailsOnly) {
    setStatusMocktailsOnly(mocktailsOnly);
    setUnlockStatus(null);
  }

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedQuery(inputValue.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [inputValue]);

  const pantry = usePantry();
  const ingredientSearch = useIngredientSearch(debouncedQuery);
  const addPantryItem = useAddPantryItem();
  const removePantryItem = useRemovePantryItem();

  // Spec 0082: the device's local day, recomputed every render and on screen
  // focus, so a screen left open past midnight updates when it comes back.
  const [, setFocusTick] = useState(0);
  useFocusEffect(useCallback(() => setFocusTick((tick) => tick + 1), []));
  const today = localToday(new Date());
  useSyrupWarningShown(pantry.data, today);

  const hasPantryItems = (pantry.data ?? []).length > 0;

  const showUnlockStatus = (status: UnlockStatus) => {
    setUnlockStatus(status);
    // iOS ignores live regions, so announce directly too.
    AccessibilityInfo.announceForAccessibility(statusText(status));
  };

  const pantryIds = new Set((pantry.data ?? []).map((item) => item.ingredientId));

  const rows = pantry.error ? [] : (pantry.data ?? []);

  // One scroll for the whole section: the panel above already takes the top
  // of the screen, so a pinned header would leave the list too little room.
  const header = (
    <View style={styles.header}>
      {/* Spec 0074 AC-1: waits for the pantry so the review can mark owned bottles. */}
      <Button
        variant="secondary"
        onPress={() => router.push("/pantry-scan")}
        disabled={!pantry.isSuccess}
        accessibilityLabel={t("pantry.scan.buttonLabel")}
        style={styles.scanButton}
      >
        {t("pantry.scan.button")}
      </Button>
      {/* Spec 0077 AC-1. */}
      <Pressable
        accessibilityRole="link"
        hitSlop={8}
        onPress={() => router.push("/starter-kit")}
        style={styles.starterKitLink}
      >
        <Text variant="bodySmall" style={{ color: pageLinkColor }}>
          {t("pantry.starterKitLink")}
        </Text>
      </Pressable>
      {/* Spec 0082 AC-5: built from the same fetched list as the rows (AC-15). */}
      {pantry.data && <SyrupWarningBanner items={pantry.data} today={today} />}
      <Input
        label={t("pantry.addIngredient")}
        placeholder={t("pantry.addIngredientPlaceholder")}
        value={inputValue}
        onChangeText={setInputValue}
      />
      {debouncedQuery !== "" && (
        <View
          style={[
            styles.searchResults,
            { borderColor: theme.border, backgroundColor: theme.surface },
          ]}
        >
          {ingredientSearch.isPending ? (
            <View style={styles.centered}>
              <Spinner label={t("pantry.searchingIngredients")} />
            </View>
          ) : (ingredientSearch.data ?? []).length === 0 ? (
            <Text variant="bodySmall" muted>
              {t("pantry.noMatchingIngredients")}
            </Text>
          ) : (
            (ingredientSearch.data ?? []).map((ingredient) => {
              const alreadyAdded = pantryIds.has(ingredient.id);
              return (
                <View key={ingredient.id} style={styles.row}>
                  <Text variant="body">{ingredient.name}</Text>
                  <Button
                    variant="secondary"
                    disabled={alreadyAdded}
                    onPress={() =>
                      addPantryItem.mutate(
                        { ingredientId: ingredient.id, name: ingredient.name },
                        { onSuccess: () => setInputValue("") },
                      )
                    }
                  >
                    {alreadyAdded ? t("common.added") : t("common.add")}
                  </Button>
                </View>
              );
            })
          )}
        </View>
      )}
      {addPantryItem.isError && (
        <Text variant="bodySmall" style={{ color: theme.danger }}>
          {t("pantry.addFailed")}
        </Text>
      )}
      {removePantryItem.isError && (
        <Text variant="bodySmall" style={{ color: theme.danger }}>
          {t("pantry.removeFailed")}
        </Text>
      )}
    </View>
  );

  if (tab === "gear") {
    return (
      <ScrollView contentContainerStyle={[styles.tabContent, { paddingBottom: tabBarSpace }]}>
        {/* Spec 0075 AC-4. */}
        <MyGearSection />
      </ScrollView>
    );
  }

  if (tab === "next" && !pantry.error && !pantry.isPending) {
    return (
      <ScrollView contentContainerStyle={[styles.tabContent, { paddingBottom: tabBarSpace }]}>
        <UnlockStatusLine status={unlockStatus} setStatus={setUnlockStatus} />
        <UnlockIngredientsSection
          hasPantryItems={hasPantryItems}
          empty={
            <EmptyState title={t("myBar.nextEmptyTitle")} description={t("myBar.nextEmptyBody")} />
          }
          onUnlocked={(count) => showUnlockStatus({ kind: "unlocked", count })}
          onHidden={(row) => showUnlockStatus({ kind: "hidden", ...row, undoError: false })}
          onRestored={(ingredientId) => setUnlockStatus(clearIfHidden(ingredientId))}
          onAction={() => setUnlockStatus(null)}
        />
      </ScrollView>
    );
  }

  return (
    <FlatList
      data={rows}
      ListHeaderComponent={tab === "bottles" ? header : null}
      keyboardShouldPersistTaps="handled"
      keyExtractor={(item) => item.ingredientId}
      contentContainerStyle={[styles.list, { paddingBottom: tabBarSpace }]}
      renderItem={({ item }) => (
        <View
          style={[styles.pantryRow, { borderColor: theme.border, backgroundColor: theme.surface }]}
        >
          <View style={styles.pantryRowText}>
            <Text variant="body">{item.name}</Text>
            {/* Spec 0082 AC-1: rows with no syrup kind look as they always have. */}
            {item.syrup && (
              <HomemadeSyrupTracker
                ingredientId={item.ingredientId}
                name={item.name}
                syrup={item.syrup}
                today={today}
              />
            )}
          </View>
          <Button
            variant="secondary"
            onPress={() => removePantryItem.mutate({ ingredientId: item.ingredientId })}
          >
            {t("common.remove")}
          </Button>
        </View>
      )}
      ListEmptyComponent={
        pantry.error ? (
          <EmptyState
            title={t("common.somethingWentWrong")}
            description={t("pantry.loadError")}
            action={<Button onPress={() => pantry.refetch()}>{t("common.retry")}</Button>}
          />
        ) : pantry.isPending ? (
          <View style={styles.centered}>
            <Spinner label={t("pantry.loading")} />
          </View>
        ) : (
          <PantryEmptyPanel>
            <EmptyState
              title={t("pantry.emptyTitle")}
              description={t("pantry.emptyDescription")}
              action={
                <Pressable
                  accessibilityRole="link"
                  hitSlop={8}
                  onPress={() => router.push("/starter-kit")}
                >
                  <Text variant="body" style={{ color: starterKitLinkColor }}>
                    {t("pantry.emptyStarterKit")}
                  </Text>
                </Pressable>
              }
            />
          </PantryEmptyPanel>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  emptyPanel: {
    paddingHorizontal: Spacing.four,
    borderRadius: Radii.large,
  },
  tabContent: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
  },
  header: {
    gap: Spacing.three,
    paddingVertical: Spacing.four,
  },
  searchResults: {
    gap: Spacing.one,
    borderWidth: 1,
    borderRadius: Spacing.two,
    padding: Spacing.two,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
  },
  list: {
    paddingHorizontal: Spacing.four,
    gap: Spacing.two,
  },
  pantryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  pantryRowText: {
    flexShrink: 1,
    gap: Spacing.half,
    paddingRight: Spacing.two,
  },
  starterKitLink: {
    alignSelf: "flex-start",
  },
  scanButton: {
    alignSelf: "flex-start",
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.six,
  },
});
