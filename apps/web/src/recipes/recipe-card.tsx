"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Card } from "@/components/card";
import { Chip } from "@/components/chip";
import { Text } from "@/components/text";
import { FavoriteToggle } from "@/favorites/favorite-toggle";
import { useFavoriteRecipeIds } from "@/favorites/use-favorites";
import { useToggleFavorite } from "@/favorites/use-favorite-mutations";
import { alcoholicStatusKey } from "./format";
import {
  buildRecipeSlugPath,
  isRecipeImageBucketUrl,
  recipeImageUrl,
  missingIngredientParts,
  type MissingIngredient,
  type RecipeGearLabels,
  type RecipeSearchResult,
} from "@bartendingapp/shared";

export interface RecipeCardProps {
  /** Gear labels (spec 0075) are present only on lists fetched with gear. */
  recipe: RecipeSearchResult & Partial<RecipeGearLabels>;
  /** The match's missing list; owned swaps read as "{missing} (you have {swap})" (spec 0111 AC-9). */
  missingIngredients?: readonly MissingIngredient[];
  /** Runs when the card is opened, before navigation (e.g. an analytics event). */
  onOpen?: () => void;
  /**
   * Spec 0097 AC-6, AC-9: the card stands for the drink's mocktail version:
   * a "Mocktail version" badge, and the link opens it with `?mocktail=1`.
   */
  mocktailVersion?: boolean;
  /** Extra lines under the card body, e.g. the creator page rating (spec 0110 AC-2). */
  footer?: ReactNode;
}

export function RecipeCard({
  recipe,
  missingIngredients,
  onOpen,
  mocktailVersion = false,
  footer,
}: RecipeCardProps) {
  const t = useTranslations("recipe");
  const tMocktail = useTranslations("mocktail");
  const tStatus = useTranslations("alcoholicStatus");
  const tGear = useTranslations("gear");
  const { data: favoriteIds } = useFavoriteRecipeIds();
  const { toggle, isPending } = useToggleFavorite();
  const isFavorited = favoriteIds?.includes(recipe.id) ?? false;

  const missingText = (items: readonly MissingIngredient[]) => {
    const { shown, remaining } = missingIngredientParts(items);
    const names = shown
      .map((part) =>
        part.ownedSwapName === null
          ? part.name
          : t("missingWithSwap", { missing: part.name, swap: part.ownedSwapName }),
      )
      .join(", ");
    return t("missingIngredients", { names, remaining });
  };

  const cardImageUrl = recipeImageUrl(recipe.imageUrl, "card");

  // Spec 0038 AC-10, stretched link: the title link's ::after covers the whole
  // card so all of it stays clickable, and draws the card's focus ring. The
  // favorite toggle is a sibling of the link (never inside it) and sits above
  // the overlay with z-10; any other interactive child added later must too.
  // Hover grow: scales up and lifts above its neighbours (z-20). Tailwind's
  // hover variant only fires on hover capable pointers, and motion-safe skips
  // it under prefers-reduced-motion. Keyboard focus gets the same lift.
  return (
    <Card className="relative flex flex-col gap-two transition-[transform,box-shadow,border-color] duration-200 ease-out hover:border-border-hover focus-within:border-border-hover motion-safe:hover:z-20 motion-safe:hover:scale-105 motion-safe:hover:shadow-xl motion-safe:focus-within:z-20 motion-safe:focus-within:scale-105 motion-safe:focus-within:shadow-xl">
      <div className="relative aspect-square w-full overflow-hidden rounded-small">
        <Image
          src={cardImageUrl ?? "/recipe-placeholder.svg"}
          alt=""
          fill
          sizes="(min-width: 768px) 240px, 45vw"
          // Our 400px card file is served as is (spec 0041 AC-11).
          unoptimized={isRecipeImageBucketUrl(cardImageUrl)}
          className="object-cover"
        />
      </div>
      <FavoriteToggle
        recipeName={recipe.name}
        isFavorited={isFavorited}
        disabled={isPending}
        onToggle={() => toggle(recipe.id, isFavorited)}
        className="absolute right-five top-five z-10"
      />
      <Text variant="subheading" as="h3">
        <Link
          href={`/recipes/${buildRecipeSlugPath(recipe.id, recipe.name, recipe.baseName)}${mocktailVersion ? "?mocktail=1" : ""}`}
          onClick={onOpen}
          className="after:absolute after:inset-0 after:rounded-large after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-focus"
        >
          {recipe.name}
        </Link>
      </Text>
      <Chip>{tStatus(alcoholicStatusKey(recipe.alcoholicStatus))}</Chip>
      {mocktailVersion && (
        // Spec 0097 AC-18: real text, so screen readers read it with the card.
        <span className="inline-flex w-fit items-center rounded-full border border-accent bg-surface px-three py-one text-label text-accent">
          {tMocktail("mocktailVersion")}
        </span>
      )}
      {recipe.missingTools && (
        // Spec 0075 AC-6, spec 0094 AC-7: one static text chip (not a
        // toggle) per missing tool, in the function's order, so each reads
        // as a label and is never only color.
        <div className="flex flex-wrap gap-one">
          {recipe.missingTools.map((tool) => (
            <span
              key={tool}
              className="inline-flex w-fit items-center rounded-full border border-border bg-surface px-three py-one text-label text-text"
            >
              {tGear(`needs.${tool}`)}
            </span>
          ))}
        </div>
      )}
      {recipe.missingGlassFamily && (
        // Spec 0075 AC-6: the quieter glass note; glass never hides a drink.
        <Text variant="bodySmall" muted>
          {tGear(`bestIn.${recipe.missingGlassFamily}`)}
        </Text>
      )}
      {missingIngredients && missingIngredients.length > 0 && (
        <Text variant="bodySmall" muted>
          {missingText(missingIngredients)}
        </Text>
      )}
      {footer}
    </Card>
  );
}
