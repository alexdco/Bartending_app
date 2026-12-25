"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import {
  buildDrinkOfTheDayOpenedEvent,
  buildRecipeSlugPath,
  isRecipeImageBucketUrl,
  recipeImageUrl,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { Link } from "@/i18n/navigation";
import { Card } from "@/components/card";
import { Chip } from "@/components/chip";
import { Text } from "@/components/text";
import { alcoholicStatusKey } from "@/recipes/format";
import { useHomeDrinkOfTheDay } from "./use-homepage-data";

// Spec 0080 AC-1: the daily card directly under the hero. Optional piece, so
// pending, failed, or empty renders nothing (AC-15).
export function DrinkOfTheDayCard({ localDate }: { localDate: string | null }) {
  const t = useTranslations("home");
  const tStatus = useTranslations("alcoholicStatus");
  const { data: recipe, isSuccess } = useHomeDrinkOfTheDay(localDate);

  if (!isSuccess || recipe === null) {
    return null;
  }

  const cardImageUrl = recipeImageUrl(recipe.imageUrl, "card");

  // Stretched link (spec 0038 AC-10 pattern): the name link's ::after covers
  // the whole card, so all of it opens the recipe and draws the focus ring.
  return (
    <section className="px-six" aria-labelledby="drink-of-the-day-label">
      <Card elevated className="relative flex items-center gap-four">
        <div className="relative aspect-square w-28 shrink-0 overflow-hidden rounded-small md:w-40">
          <Image
            src={cardImageUrl ?? "/recipe-placeholder.svg"}
            alt=""
            fill
            sizes="(min-width: 768px) 160px, 112px"
            unoptimized={isRecipeImageBucketUrl(cardImageUrl)}
            className="object-cover"
          />
        </div>
        <div className="flex min-w-0 flex-col items-start gap-two">
          <Text variant="label" className="text-accent-soft" id="drink-of-the-day-label">
            {t("drinkOfTheDay")}
          </Text>
          <Text variant="heading" as="h2">
            <Link
              href={`/recipes/${buildRecipeSlugPath(recipe.id, recipe.name, recipe.baseName)}`}
              onClick={() => {
                // AC-16: the stretched link covers the card, so any tap lands here.
                const event = buildDrinkOfTheDayOpenedEvent({ recipe_id: recipe.id });
                track(event.name, event.properties);
              }}
              className="after:absolute after:inset-0 after:rounded-large after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-focus"
            >
              {recipe.name}
            </Link>
          </Text>
          <Chip>{tStatus(alcoholicStatusKey(recipe.alcoholicStatus))}</Chip>
        </div>
      </Card>
    </section>
  );
}
