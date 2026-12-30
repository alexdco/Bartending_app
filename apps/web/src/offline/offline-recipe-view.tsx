"use client";

import { useState } from "react";
import Image from "next/image";
import { useIsRestoring, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  isRecipeImageBucketUrl,
  recipeImageUrl,
  type ConvertibleUnit,
  type Locale,
} from "@bartendingapp/shared";
import { Chip } from "@/components/chip";
import { Text } from "@/components/text";

import { alcoholicStatusKey } from "@/recipes/format";
import { IngredientList } from "@/recipes/ingredient-list";
import { recipeDetailQueryOptions } from "@/recipes/use-recipe-detail";
import { OfflineNotAvailable } from "./offline-not-available";
import { RECIPE_PLACEHOLDER_PATH } from "./sw-routes";

const NO_PICK = () => undefined;

/**
 * The photos to try, in order (spec 0086 AC-5): the hero the recipe page
 * showed, then the card the favorites prefetch saved (the same URL for a
 * TheCocktailDB photo, a sibling file for our bucket), then the placeholder.
 */
export function offlinePhotoSources(imageUrl: string | null): readonly string[] {
  const card = recipeImageUrl(imageUrl, "card");
  return [
    ...new Set([imageUrl, card].filter((url): url is string => url !== null)),
    RECIPE_PLACEHOLDER_PATH,
  ];
}

/** The hero photo if the browser kept it, else the card, else the placeholder. */
function OfflinePhoto({ imageUrl, alt }: { imageUrl: string | null; alt: string }) {
  const sources = offlinePhotoSources(imageUrl);
  const [attempt, setAttempt] = useState(0);
  const src = sources[Math.min(attempt, sources.length - 1)] ?? RECIPE_PLACEHOLDER_PATH;
  return (
    <div className="relative aspect-video mx-auto w-full max-w-3xl overflow-hidden rounded-medium">
      <Image
        key={src}
        src={src}
        alt={alt}
        fill
        sizes="(min-width: 768px) 768px, 100vw"
        className="object-cover"
        // Cards are already 400px in our bucket and render unoptimized, as on recipe cards.
        unoptimized={src !== imageUrl && isRecipeImageBucketUrl(src)}
        onError={() => setAttempt((current) => current + 1)}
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
  const tRecipe = useTranslations("recipe");
  const tStatus = useTranslations("alcoholicStatus");
  const tMethods = useTranslations("methods");
  const isRestoring = useIsRestoring();
  const [unit, setUnit] = useState<ConvertibleUnit>("oz");
  const { data: recipe, fetchStatus } = useQuery(recipeDetailQueryOptions(id, locale));

  // AC-20: render whenever data exists, even while the query is paused.
  if (recipe) {
    return (
      <article className="flex flex-col gap-four">
        <OfflinePhoto imageUrl={recipe.imageUrl} alt={recipe.name} />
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
            alcoholFree={recipe.alcoholicStatus === "non_alcoholic"}
            // Spec 0111: no swaps offline. This copy reads the persisted cache,
            // whose older entries have no swaps (homeSwapRows reads them as []).
            homeSwaps={false}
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
  return <OfflineNotAvailable locale={locale} />;
}
