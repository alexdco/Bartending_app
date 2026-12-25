"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/button";
import { Hero } from "./hero";
import { DrinkOfTheDayCard } from "./drink-of-the-day-card";
import { SeasonalCarousel } from "./seasonal-carousel";
import { RegionShortcutRow } from "./region-shortcut-row";
import { DrinkIdeasCarousel } from "./drink-ideas-carousel";
import { RecentlyViewedCarousel } from "./recently-viewed-carousel";
import { RecommendationsCarousel } from "./recommendations-carousel";
import { PopularByRegionCarousel } from "./popular-by-region-carousel";
import { useHomePopularRegions } from "./use-homepage-data";
import { useLocalDate } from "./use-local-date";
import { TasteQuizCard } from "@/taste-profile/taste-quiz-card";

export function HomePageClient() {
  const t = useTranslations("home");
  const [sessionErrorCount, setSessionErrorCount] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const { data: regions } = useHomePopularRegions();
  const firstRegion = regions?.[0] ?? null;
  const localDate = useLocalDate();

  const onSessionError = () => setSessionErrorCount((count) => count + 1);
  const showBanner = sessionErrorCount > 0 && !dismissed;

  return (
    <div className="flex flex-col gap-six pb-six">
      {showBanner && (
        <div className="mx-six flex items-center justify-between gap-three rounded-large border border-border bg-surface p-four">
          <span className="text-body text-text">{t("loadError")}</span>
          <div className="flex items-center gap-two">
            <Button
              variant="secondary"
              onClick={() => {
                setDismissed(false);
                window.location.reload();
              }}
            >
              {t("retry")}
            </Button>
            <Button variant="secondary" onClick={() => setDismissed(true)}>
              {t("dismiss")}
            </Button>
          </div>
        </div>
      )}

      <Hero />

      {/* Spec 0080 AC-1: directly under the hero. */}
      <DrinkOfTheDayCard localDate={localDate} />
      {/* Spec 0080 AC-5: directly under the daily card. */}
      <SeasonalCarousel localDate={localDate} />

      {regions && regions.length > 0 && <RegionShortcutRow regions={regions} />}

      {/* Spec 0081 AC-7: only with no profile and not dismissed on this device. */}
      <TasteQuizCard />

      <DrinkIdeasCarousel onSessionError={onSessionError} />
      <RecommendationsCarousel onSessionError={onSessionError} />
      <RecentlyViewedCarousel />
      {firstRegion && <PopularByRegionCarousel region={firstRegion} />}
    </div>
  );
}
