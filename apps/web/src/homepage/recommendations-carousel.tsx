"use client";

import { useTranslations } from "next-intl";
import {
  HOMEPAGE_CAROUSEL_LIMIT,
  hasNoRealRecommendations,
  isSessionError,
} from "@bartendingapp/shared";
import { RecipeCard } from "@/recipes/recipe-card";
import { Carousel, CarouselItem, CarouselSkeleton } from "./carousel";
import { ClassicsCarousel } from "./classics-carousel";
import { useHomeRecommendations } from "./use-homepage-data";

export function RecommendationsCarousel({ onSessionError }: { onSessionError: () => void }) {
  const t = useTranslations("home");
  const { data, error, isPending } = useHomeRecommendations();

  if (isPending) {
    return <CarouselSkeleton title={t("recommendedForYou")} />;
  }

  if (error) {
    if (isSessionError(error)) {
      onSessionError();
    }
    return null;
  }

  const recipes = (data ?? []).slice(0, HOMEPAGE_CAROUSEL_LIMIT);

  // Spec 0038 AC-4: succeeded with nothing but the A to Z fallback (a guest
  // with no signals) or zero rows, so offer classics instead.
  if (hasNoRealRecommendations(recipes)) {
    return <ClassicsCarousel />;
  }

  return (
    <div className="px-six">
      <Carousel title={t("recommendedForYou")}>
        {recipes.map((recipe) => (
          <CarouselItem key={recipe.id}>
            <RecipeCard recipe={recipe} />
          </CarouselItem>
        ))}
      </Carousel>
    </div>
  );
}
