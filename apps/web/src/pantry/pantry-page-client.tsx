"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { localToday } from "@bartendingapp/shared";
import { Link } from "@/i18n/navigation";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { RecipeCard } from "@/recipes/recipe-card";
import { useDrinkIdeas, useDrinkIdeasGearEmpty } from "@/drink-ideas/use-drink-ideas";
import { GearEmptyState } from "./gear-empty-state";
import { GearFilterChip } from "./gear-filter-chip";
import { useIngredientSearch } from "./use-ingredient-search";
import { usePantry } from "./use-pantry";
import { useAddPantryItem, useRemovePantryItem } from "./use-pantry-mutations";
import { PantryShoppingSwitcher } from "./pantry-shopping-switcher";
import { UnlockIngredientsSection } from "./unlock-ingredients-section";
import { clearIfHidden, UnlockStatusLine, type UnlockStatus } from "./unlock-status-line";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";
import { ShelfScan } from "./shelf-scan";
import { MyGearSection } from "./my-gear-section";
import { HomemadeSyrupTracker } from "./homemade-syrup-tracker";
import { SyrupWarningBanner } from "./syrup-warning-banner";
import { useSyrupWarningShown } from "./use-syrup-warning-shown";
import { useOfflineLock } from "@/offline/use-is-offline";

const DEBOUNCE_MS = 300;

export function PantryPageClient() {
  const t = useTranslations("pantry");
  const tCommon = useTranslations("common");
  const [inputValue, setInputValue] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  // Spec 0070 AC-7, spec 0093 AC-3: lives outside the section so it survives
  // the last row leaving.
  const [unlockStatus, setUnlockStatus] = useState<UnlockStatus | null>(null);
  // Spec 0093 AC-3: a mode or filter change clears the line, so an alcoholic
  // name never stays on screen in mocktails mode. Adjusted during render, the
  // React pattern for resetting state when a value changes.
  const { mocktailsOnly } = useMocktailsQuery();
  const [statusMocktailsOnly, setStatusMocktailsOnly] = useState(mocktailsOnly);
  if (statusMocktailsOnly !== mocktailsOnly) {
    setStatusMocktailsOnly(mocktailsOnly);
    setUnlockStatus(null);
  }
  // Spec 0074 AC-6: announced after a shelf scan's Add lands.
  const [scanAddedCount, setScanAddedCount] = useState<number | null>(null);
  const tScan = useTranslations("pantry.scan");

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedQuery(inputValue.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [inputValue]);

  const pantry = usePantry();
  const ingredientSearch = useIngredientSearch(debouncedQuery);
  const addPantryItem = useAddPantryItem();
  const removePantryItem = useRemovePantryItem();
  const drinkIdeas = useDrinkIdeas();
  const offline = useOfflineLock();

  const pantryIds = useMemo(
    () => new Set((pantry.data ?? []).map((item) => item.ingredientId)),
    [pantry.data],
  );

  // Spec 0082: the device's local day, recomputed every render, so a page
  // left open past midnight updates on its next render.
  const today = localToday(new Date());
  useSyrupWarningShown(pantry.data, today);

  const drinkIdeaMatches = useMemo(() => drinkIdeas.data?.pages.flat() ?? [], [drinkIdeas.data]);
  const hasPantryItems = (pantry.data ?? []).length > 0;
  // Spec 0075 AC-11: an empty page 1 with the gear filter on.
  const gearEmpty = useDrinkIdeasGearEmpty(
    !drinkIdeas.isPending && !drinkIdeas.error && drinkIdeaMatches.length === 0,
  );

  return (
    <div className="flex flex-col gap-four p-six">
      <BackButton />
      <div className="flex items-center gap-two">
        <Text variant="display" as="h1">
          {t("title")}
        </Text>
        <PantryShoppingSwitcher />
      </div>
      {/* Spec 0077 AC-1. */}
      <Link href="/starter-kit" className="self-start text-body-small text-accent-soft underline">
        {t("starterKitLink")}
      </Link>

      {/* Spec 0082 AC-5: built from the same fetched list as the rows (AC-15). */}
      {pantry.data && <SyrupWarningBanner items={pantry.data} today={today} />}

      <div className="flex flex-col gap-two">
        <Input
          label={t("addIngredient")}
          placeholder={t("addIngredientPlaceholder")}
          disabled={offline.locked}
          value={inputValue}
          onChange={(event) => setInputValue(event.target.value)}
        />
        <ShelfScan
          pantryIds={pantryIds}
          pantryReady={pantry.isSuccess}
          onAdded={setScanAddedCount}
        />
        <Text
          variant="bodySmall"
          role="status"
          className={scanAddedCount === null ? "sr-only" : ""}
        >
          {scanAddedCount === null ? "" : tScan("added", { count: scanAddedCount })}
        </Text>
        {debouncedQuery !== "" && (
          <div className="flex flex-col gap-one rounded-medium border border-border bg-surface p-two">
            {ingredientSearch.isPending ? (
              <div className="flex justify-center py-two">
                <Spinner label={t("searchingIngredients")} />
              </div>
            ) : (ingredientSearch.data ?? []).length === 0 ? (
              <Text variant="bodySmall" muted>
                {t("noMatchingIngredients")}
              </Text>
            ) : (
              (ingredientSearch.data ?? []).map((ingredient) => {
                const alreadyAdded = pantryIds.has(ingredient.id);
                return (
                  <div
                    key={ingredient.id}
                    className="flex items-center justify-between gap-two px-two py-one"
                  >
                    <Text variant="body">{ingredient.name}</Text>
                    <Button
                      variant="secondary"
                      disabled={alreadyAdded || offline.locked}
                      aria-label={offline.label}
                      onClick={() =>
                        addPantryItem.mutate(
                          { ingredientId: ingredient.id, name: ingredient.name },
                          { onSuccess: () => setInputValue("") },
                        )
                      }
                    >
                      {alreadyAdded ? tCommon("added") : tCommon("add")}
                    </Button>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {addPantryItem.isError && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("addFailed")}
        </Text>
      )}
      {removePantryItem.isError && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("removeFailed")}
        </Text>
      )}

      <section className="flex flex-col gap-two">
        <Text variant="heading" as="h2">
          {t("inYourPantry")}
        </Text>

        {pantry.error ? (
          <EmptyState
            title={tCommon("somethingWentWrong")}
            description={t("loadError")}
            action={<Button onClick={() => pantry.refetch()}>{tCommon("retry")}</Button>}
          />
        ) : pantry.isPending ? (
          <div className="flex justify-center py-six">
            <Spinner label={t("loading")} />
          </div>
        ) : (pantry.data ?? []).length === 0 ? (
          <div className="surface-inverse rounded-large border border-border-subtle bg-surface-empty px-four">
            <EmptyState
              title={t("emptyTitle")}
              description={t("emptyDescription")}
              action={
                <Link href="/starter-kit" className="text-body text-accent-soft underline">
                  {t("emptyStarterKit")}
                </Link>
              }
            />
          </div>
        ) : (
          <ul className="flex flex-col gap-one">
            {(pantry.data ?? []).map((item) => (
              <li
                key={item.ingredientId}
                className="flex items-center justify-between gap-two rounded-medium border border-border bg-surface px-three py-two"
              >
                <div className="flex min-w-0 flex-col gap-half">
                  <Text variant="body" className="break-words">
                    {item.name}
                  </Text>
                  {/* Spec 0082 AC-1: rows with no syrup kind look as they always have. */}
                  {item.syrup && (
                    <HomemadeSyrupTracker
                      ingredientId={item.ingredientId}
                      name={item.name}
                      syrup={item.syrup}
                      today={today}
                    />
                  )}
                </div>
                <Button
                  variant="secondary"
                  className="shrink-0"
                  disabled={offline.locked}
                  aria-label={offline.label}
                  onClick={() => removePantryItem.mutate({ ingredientId: item.ingredientId })}
                >
                  {tCommon("remove")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <MyGearSection />

      <UnlockStatusLine status={unlockStatus} setStatus={setUnlockStatus} />

      <UnlockIngredientsSection
        hasPantryItems={hasPantryItems}
        onUnlocked={(count) => setUnlockStatus({ kind: "unlocked", count })}
        onHidden={(row) => setUnlockStatus({ kind: "hidden", ...row, undoError: false })}
        onRestored={(ingredientId) => setUnlockStatus(clearIfHidden(ingredientId))}
        onAction={() => setUnlockStatus(null)}
      />

      {hasPantryItems && (
        <section className="flex flex-col gap-three">
          <Text variant="heading" as="h2">
            {t("drinkIdeas")}
          </Text>
          <GearFilterChip surface="drink_ideas" />

          {drinkIdeas.error ? (
            <EmptyState
              title={tCommon("somethingWentWrong")}
              description={t("drinkIdeasLoadError")}
              action={<Button onClick={() => drinkIdeas.refetch()}>{tCommon("retry")}</Button>}
            />
          ) : drinkIdeas.isPending || gearEmpty.pending ? (
            <div className="flex justify-center py-six">
              <Spinner label={t("drinkIdeasLoading")} />
            </div>
          ) : gearEmpty.hidEverything ? (
            <GearEmptyState />
          ) : drinkIdeaMatches.length === 0 ? (
            <EmptyState
              title={t("drinkIdeasEmptyTitle")}
              description={t("drinkIdeasEmptyDescription")}
            />
          ) : (
            <div className="grid grid-cols-2 gap-three sm:grid-cols-3 md:grid-cols-4">
              {drinkIdeaMatches.map((match) => (
                <RecipeCard
                  key={match.id}
                  recipe={{
                    id: match.id,
                    name: match.name,
                    baseName: match.baseName,
                    imageUrl: match.imageUrl,
                    alcoholicStatus: match.alcoholicStatus,
                    missingTools: match.missingTools,
                    missingGlassFamily: match.missingGlassFamily,
                  }}
                  missingIngredientNames={match.missingIngredients.map(
                    (ingredient) => ingredient.name,
                  )}
                />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
