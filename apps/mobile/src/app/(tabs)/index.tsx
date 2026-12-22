import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { Hero } from "@/homepage/hero";
import { DrinkOfTheDayCard } from "@/homepage/drink-of-the-day-card";
import { SeasonalCarousel } from "@/homepage/seasonal-carousel";
import { useLocalDate } from "@/homepage/use-local-date";
import { RegionShortcutRow } from "@/homepage/region-shortcut-row";
import { DrinkIdeasCarousel } from "@/homepage/drink-ideas-carousel";
import { RecentlyViewedCarousel } from "@/homepage/recently-viewed-carousel";
import { RecommendationsCarousel } from "@/homepage/recommendations-carousel";
import { PopularByRegionCarousel } from "@/homepage/popular-by-region-carousel";
import { useHomePopularRegions } from "@/homepage/use-homepage-data";
import { MocktailsBadge } from "@/mocktails/mocktails-badge";
import { DrinkFilterToggle } from "@/mocktails/drink-filter-toggle";
import { TasteQuizCard } from "@/taste-profile/taste-quiz-card";
import { LearnCard } from "@/homepage/learn-card";

export default function HomeScreen() {
  const theme = useTheme();
  const [sessionErrorCount, setSessionErrorCount] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const regionsQuery = useHomePopularRegions();
  const regions = regionsQuery.data ?? [];
  const firstRegion = regions[0] ?? null;
  const localDate = useLocalDate();

  const onSessionError = () => setSessionErrorCount((count) => count + 1);
  const showBanner = sessionErrorCount > 0 && !dismissed;

  return (
    // The header badge bar and the tab bar already clear the system bars.
    <SafeAreaView
      edges={["left", "right"]}
      style={[styles.container, { backgroundColor: theme.bg }]}
    >
      <ScrollView contentContainerStyle={styles.list}>
        {/* Spec 0063 AC-15: plain text pill, only in mocktails only mode. */}
        <MocktailsBadge />
        {/* Adults: switch every list between all drinks and mocktails only. */}
        <DrinkFilterToggle />

        {showBanner && (
          <View
            style={[styles.banner, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Text variant="body">Something went wrong loading your homepage.</Text>
            <View style={styles.bannerActions}>
              <Button variant="secondary" onPress={() => setDismissed(true)}>
                Dismiss
              </Button>
            </View>
          </View>
        )}

        <Hero />

        {/* Spec 0080 AC-1: directly under the hero. */}
        <DrinkOfTheDayCard localDate={localDate} />
        {/* Spec 0080 AC-5: directly under the daily card. */}
        <SeasonalCarousel localDate={localDate} />

        {regions.length > 0 && <RegionShortcutRow regions={regions} />}

        {/* Spec 0081 AC-7: only with no profile and not dismissed on this device. */}
        <TasteQuizCard />

        <DrinkIdeasCarousel onSessionError={onSessionError} />
        <RecommendationsCarousel onSessionError={onSessionError} />
        <RecentlyViewedCarousel />
        {firstRegion && <PopularByRegionCarousel region={firstRegion} />}

        {/* Learn is a stack screen, not a tab (Android caps the bar at 6), so Home links to it. */}
        <LearnCard />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  list: {
    gap: Spacing.five,
    paddingBottom: Spacing.six,
  },
  banner: {
    marginHorizontal: Spacing.four,
    gap: Spacing.two,
    borderRadius: Spacing.three,
    borderWidth: 1,
    padding: Spacing.four,
  },
  bannerActions: {
    flexDirection: "row",
    gap: Spacing.two,
  },
});
