"use client";

import { useState } from "react";
import Image from "next/image";
import { useIsRestoring, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { fetchRecipeDetail, type ConvertibleUnit, type Locale } from "@bartendingapp/shared";
import { Chip } from "@/components/chip";
import { Text } from "@/components/text";
import { supabase } from "@/lib/supabase";
import { alcoholicStatusKey } from "@/recipes/format";
import { IngredientList } from "@/recipes/ingredient-list";
import { recipeDetailQueryKey } from "@/recipes/use-recipe-detail";
import { OfflineLinks } from "./offline-links";

const NO_PICK = () => undefined;
const PLACEHOLDER = "/recipe-placeholder.svg";

/** The hero photo if the browser kept it, else the placeholder (spec 0086 AC-5). */
function OfflinePhoto({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="relative aspect-video mx-auto w-full max-w-3xl overflow-hidden rounded-medium">
      <Image
        src={failed || !src ? PLACEHOLDER : src}
        alt={alt}
        fill
        sizes="(min-width: 768px) 768px, 100vw"
        className="object-cover"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

/**
 * Spec 0086 AC-5: a saved recipe, read only, from the persisted
 * `["recipes","detail",id,locale]` query. Comments, recommendations, similar
 * recipes, food pairings, journal, versions, and allergens are left out.
 */
export function OfflineRecipeView({ id, locale }: { id: string; locale: Locale }) {
  const t = useTranslations("offline");
  const tRecipe = useTranslations("recipe");
  const tStatus = useTranslations("alcoholicStatus");
  const tMethods = useTranslations("methods");
  const isRestoring = useIsRestoring();
  const [unit, setUnit] = useState<ConvertibleUnit>("oz");
  const { data: recipe, fetchStatus } = useQuery({
    queryKey: recipeDetailQueryKey(id, locale),
    queryFn: () => fetchRecipeDetail(supabase, id, locale),
  });

  // AC-20: render whenever data exists, even while the query is paused.
  if (recipe) {
    return (
      <article className="flex flex-col gap-four">
        <OfflinePhoto src={recipe.imageUrl} alt={recipe.name} />
        <Text variant="display" as="h1">
          {recipe.name}
        </Text>
        <div className="flex flex-wrap items-center gap-two">
          <Chip>{tStatus(alcoholicStatusKey(recipe.alcoholicStatus))}</Chip>
          {recipe.glass && <Chip>{recipe.glass}</Chip>}
          {recipe.method && <Chip>{tMethods(recipe.method)}</Chip>}
        </div>
        <section className="flex flex-col gap-two">
          <Text variant="heading" as="h2">
            {tRecipe("ingredients")}
          </Text>
          <IngredientList
            ingredients={recipe.ingredients}
            mocktail={null}
            onPick={NO_PICK}
            unit={unit}
            onUnitChange={setUnit}
          />
        </section>
        <section className="flex flex-col gap-two">
          <Text variant="heading" as="h2">
            {tRecipe("instructions")}
          </Text>
          <Text variant="body" className="whitespace-pre-line">
            {recipe.instructions}
          </Text>
        </section>
        {recipe.bartenderTip && (
          <section className="flex flex-col gap-two">
            <Text variant="heading" as="h2">
              {tRecipe("bartenderTip")}
            </Text>
            <Text variant="body">{recipe.bartenderTip}</Text>
          </section>
        )}
        {recipe.presentationTip && (
          <section className="flex flex-col gap-two">
            <Text variant="heading" as="h2">
              {tRecipe("presentationTip")}
            </Text>
            <Text variant="body">{recipe.presentationTip}</Text>
          </section>
        )}
      </article>
    );
  }

  if (isRestoring || fetchStatus === "fetching") {
    return (
      <div aria-hidden="true" className="h-64 w-full animate-pulse rounded-medium bg-surface" />
    );
  }

  // AC-6: not saved on this browser.
  return (
    <section className="flex flex-col gap-four">
      <Text variant="display" as="h1">
        {t("notAvailableTitle")}
      </Text>
      <Text variant="body" muted>
        {t("notAvailableBody")}
      </Text>
      <OfflineLinks locale={locale} />
    </section>
  );
}
