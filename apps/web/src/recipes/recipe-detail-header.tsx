"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { SaveToCollection } from "@/collections/save-to-collection";
import { Chip } from "@/components/chip";
import { CreatorCredit } from "@/creators/creator-credit";
import { Text } from "@/components/text";
import { FavoriteToggle } from "@/favorites/favorite-toggle";
import { useAddFavorite, useRemoveFavorite } from "@/favorites/use-favorite-mutations";
import { AddToParty } from "@/party/add-to-party";
import { RecipeRating } from "@/ratings/recipe-rating";
import { alcoholicStatusKey } from "./format";
import { RecipeShareActions } from "./recipe-share-actions";
import { StrengthLine } from "./strength-line";
import {
  buildRecipeSlugPath,
  THECOCKTAILDB_CREDIT_URL,
  type RecipeDetail,
} from "@bartendingapp/shared";
import { Link } from "@/i18n/navigation";

export interface RecipeDetailHeaderProps {
  recipe: RecipeDetail;
  /** The absolute canonical URL, built on the server so Share awaits nothing (spec 0071). */
  shareUrl: string;
}

export function RecipeDetailHeader({ recipe, shareUrl }: RecipeDetailHeaderProps) {
  const tStatus = useTranslations("alcoholicStatus");
  const tRecipe = useTranslations("recipe");
  const addFavorite = useAddFavorite();
  const removeFavorite = useRemoveFavorite();
  const [isFavorited, setIsFavorited] = useState(recipe.isFavorited);

  const handleToggle = () => {
    const nextIsFavorited = !isFavorited;
    setIsFavorited(nextIsFavorited);

    const mutation = nextIsFavorited ? addFavorite : removeFavorite;
    mutation.mutate({ recipeId: recipe.id }, { onError: () => setIsFavorited(!nextIsFavorited) });
  };

  return (
    <header className="flex flex-col gap-three">
      {/* Spec 0071 AC-7: the photo prints small, capped at 6 cm wide. */}
      <div className="relative aspect-video mx-auto w-full max-w-3xl overflow-hidden rounded-medium print:mx-0 print:max-w-[6cm]">
        <Image
          src={recipe.imageUrl ?? "/recipe-placeholder.svg"}
          alt={recipe.name}
          fill
          sizes="(min-width: 768px) 768px, 100vw"
          className="object-cover"
          priority
        />
        <div className="absolute right-three top-three flex items-start gap-two print:hidden">
          <RecipeShareActions recipeId={recipe.id} recipeName={recipe.name} shareUrl={shareUrl} />
          {/* Spec 0073 AC-4: save this drink into the user's collections. */}
          <SaveToCollection recipeId={recipe.id} recipeName={recipe.name} />
          <FavoriteToggle
            recipeName={recipe.name}
            isFavorited={isFavorited}
            disabled={addFavorite.isPending || removeFavorite.isPending}
            onToggle={handleToggle}
          />
        </div>
      </div>
      <Text variant="display" as="h1">
        {recipe.name}
      </Text>
      <div className="flex flex-wrap items-center gap-two">
        <Chip>{tStatus(alcoholicStatusKey(recipe.alcoholicStatus))}</Chip>
        {recipe.glass && <Chip>{recipe.glass}</Chip>}
        {/* Spec 0078 AC-1: the strength estimate follows the status and glass chips.
            Keyed by recipe so its info panel closes when the recipe changes (AC-6). */}
        <StrengthLine key={recipe.id} recipe={recipe} />
      </div>
      {/* Spec 0072 AC-4: add this drink to a party plan. */}
      <AddToParty recipeId={recipe.id} />
      <div className="print:hidden">
        <RecipeRating recipeId={recipe.id} />
      </div>
      {/* Spec 0064 AC-16: the name is read live from the author's profile;
          spec 0110 AC-4: it links to their creator page while it is shown. */}
      {recipe.credit && (
        <CreatorCredit
          recipeId={recipe.id}
          credit={recipe.credit}
          serverPublicId={recipe.creatorPublicId}
        />
      )}
      {/* Spec 0083 AC-17: present only while the original is visible to this reader. */}
      {recipe.basedOn && (
        <Text variant="bodySmall" muted>
          <Link
            href={`/recipes/${buildRecipeSlugPath(
              recipe.basedOn.id,
              recipe.basedOn.name,
              recipe.basedOn.baseName,
            )}`}
            className="underline hover:text-text"
          >
            {tRecipe("riffOn", { recipe: recipe.basedOn.name })}
          </Link>
        </Text>
      )}
      {recipe.isCocktailDbRecipe && (
        <Text variant="bodySmall" muted>
          <a
            href={THECOCKTAILDB_CREDIT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-text"
          >
            {tRecipe("cocktailDbCredit")}
          </a>
        </Text>
      )}
    </header>
  );
}
