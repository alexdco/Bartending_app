"use client";

import { buildSeasonalCollectionOpenedEvent } from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { RecipeCard } from "@/recipes/recipe-card";
import { Carousel, CarouselItem } from "./carousel";
import { useHomeSeasonalCollection } from "./use-homepage-data";

// Spec 0080 AC-5: the seasonal row directly under the daily card. Its title
// opens the full collection page. Optional row, so pending, failed, or empty
// renders nothing (AC-15); no collection qualifying also renders nothing
// (AC-6).
export function SeasonalCarousel({ localDate }: { localDate: string | null }) {
  const { data: collection, isSuccess } = useHomeSeasonalCollection(localDate);

  if (!isSuccess || collection === null || collection.recipes.length === 0) {
    return null;
  }

  return (
    <div className="px-six">
      <Carousel
        title={collection.name}
        titleHref={`/seasonal/${collection.slug}`}
        onTitleClick={() => {
          // AC-16: only the title counts; drink cards are ordinary recipe opens.
          const event = buildSeasonalCollectionOpenedEvent({
            slug: collection.slug,
            source: "home_row",
          });
          track(event.name, event.properties);
        }}
      >
        {collection.recipes.map((recipe) => (
          <CarouselItem key={recipe.id}>
            <RecipeCard recipe={recipe} />
          </CarouselItem>
        ))}
      </Carousel>
    </div>
  );
}
