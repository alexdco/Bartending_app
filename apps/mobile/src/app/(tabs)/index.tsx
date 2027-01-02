import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/button";
import { useTabBarSpace } from "@/components/tab-bar-space";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { DrinkOfTheDayHero } from "@/homepage/drink-of-the-day-hero";
import { HomeMenu } from "@/homepage/home-menu";
import { SeasonalCarousel } from "@/homepage/seasonal-carousel";
import { useLocalDate } from "@/homepage/use-local-date";
import { DrinkIdeasCarousel } from "@/homepage/drink-ideas-carousel";
import { RecentlyViewedCarousel } from "@/homepage/recently-viewed-carousel";
import { RecommendationsCarousel } from "@/homepage/recommendations-carousel";
import { PopularByRegionCarousel } from "@/homepage/popular-by-region-carousel";
import { useHomePopularRegions } from "@/homepage/use-homepage-data";
import { MocktailsBadge } from "@/mocktails/mocktails-badge";
import { TasteQuizCard } from "@/taste-profile/taste-quiz-card";
import { SavedForOfflineSection } from "@/offline/saved-for-offline-section";

export default function HomeScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarSpace = useTabBarSpace();
  const [sessionErrorCount, setSessionErrorCount] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const regionsQuery = useHomePopularRegions();
  const regions = regionsQuery.data ?? [];
  const firstRegion = regions[0] ?? null;
  const localDate = useLocalDate();

  const onSessionError = () => setSessionErrorCount((count) => count + 1);
  const showBanner = sessionErrorCount > 0 && !dismissed;

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={[styles.list, { paddingBottom: tabBarSpace }]}>
        {/* Spec 0106 AC-6, spec 0080 AC-1: the daily drink opens the page. */}
        <DrinkOfTheDayHero localDate={localDate} />

        {/* Spec 0114 AC-7, AC-12: offline only, the first section under the panel. */}
        <SavedForOfflineSection />

        {/* Spec 0063 AC-15: plain text pill, only in mocktails only mode. */}
        <MocktailsBadge />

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

        <HomeMenu />

        <SeasonalCarousel localDate={localDate} />

        {/* Spec 0081 AC-7: only with no profile and not dismissed on this device. */}
        <TasteQuizCard />

        <DrinkIdeasCarousel onSessionError={onSessionError} />
        <RecommendationsCarousel onSessionError={onSessionError} />
        <RecentlyViewedCarousel />
        {firstRegion && <PopularByRegionCarousel region={firstRegion} />}
      </ScrollView>
      {/* Keeps the forest behind the light status bar icons once the panel
          has scrolled away. */}
      <View style={[styles.statusBar, { height: insets.top, backgroundColor: theme.surfaceNav }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  list: {
    gap: Spacing.five,
  },
  statusBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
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
