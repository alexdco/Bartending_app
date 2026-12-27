import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { ensureAnonymousSession, isMocktailsOnly } from "@bartendingapp/shared";
import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { Platform, useColorScheme } from "react-native";
import { I18nextProvider } from "react-i18next";

import { AnimatedSplashOverlay } from "@/components/animated-icon";
import { DISPLAY_FONT } from "@/constants/theme";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/auth/use-session";
import { identify, initAnalytics } from "@/analytics/posthog-client";
import { flushPendingLinkOpen } from "@/analytics/link-open";
import { AgeGateOverlay } from "@/age-gate/age-gate-overlay";
import { useAgeGate } from "@/age-gate/use-age-gate";
import { MocktailsOnlyProvider } from "@/mocktails/mocktails-context";
import { i18n, initI18n } from "@/i18n";
import { useBarRemovalEviction } from "@/service/use-bar-removal-eviction";
import { useApplyThemePreference } from "@/appearance/use-apply-theme-preference";
import { SearchSortProvider } from "@/recipes/search-sort-context";
import { sweepGuidedResume } from "@/guided-mode/guided-resume-storage";
import { MODAL_ROUTES } from "@/navigation/modal-routes";

SplashScreen.preventAutoHideAsync();

// A deep link straight onto a stack screen still gets the tabs (Home) beneath
// it, so back lands on Home instead of exiting (spec 0102 AC-6).
export const unstable_settings = { anchor: "(tabs)" };

// Spec 0104 AC-1: the capture flows slide up as modals. iOS keeps its native
// page sheet transition; Android gets an explicit slide up from the bottom.
const MODAL_SCREEN_OPTIONS = {
  presentation: "modal",
  ...Platform.select({ android: { animation: "slide_from_bottom" } as const, default: {} }),
} as const;

const queryClient = new QueryClient();

// Bartender Mode's offline requirement (spec 0023-quick-build-mode.md,
// AC-6): a bartender's already opened recipes must render with no network
// connection even after the app is fully closed and reopened, which an in
// memory QueryClient alone can't do. Only the query keys Quick Build Mode
// and the Service screen actually need offline are persisted (see
// shouldDehydrateQuery below); everything else in the app keeps the plain
// in memory cache behavior it already has.
const asyncStoragePersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: "bartenderModeQueryCache",
});

// "glossary": spec 0084 AC-9, so the glossary is read at most once per locale
// per 24 hours and survives a relaunch within `maxAge` (it can't make a recipe
// readable offline on its own).
// "preferences": the stored theme, so a relaunch opens in it without a flash.
const PERSISTED_QUERY_KEY_PREFIXES = [
  "bar-service-data",
  "quick-build-recipe",
  "glossary",
  "preferences",
];

// Only a query holding data is saved, so a pending or failed first read is
// never persisted. Not `status === "success"` (TanStack's default): with no
// onlineManager, an offline refetch fails and flips a query that still holds
// its data to "error", and the strict rule would then drop a saved Quick
// Build recipe from storage (spec 0023 AC-6).
const shouldDehydrateQuery = (query: { queryKey: readonly unknown[]; state: { data: unknown } }) =>
  query.state.data !== undefined &&
  typeof query.queryKey[0] === "string" &&
  PERSISTED_QUERY_KEY_PREFIXES.includes(query.queryKey[0]);

const PERSIST_OPTIONS = {
  persister: asyncStoragePersister,
  // Bump this when a persisted query's shape changes incompatibly, so a
  // stale shape from a previous build is never deserialized (per this
  // spec's "buster key tied to the app version" requirement).
  buster: "bartender-mode-v3",
  maxAge: 24 * 60 * 60 * 1000,
  dehydrateOptions: { shouldDehydrateQuery },
};

// Mounted inside PersistQueryClientProvider so it can call useQueryClient();
// runs on mount and on every foreground while a linked session exists.
function BarRemovalEvictionRunner() {
  useBarRemovalEviction();
  return null;
}

// Applies the account page's theme choice (System / Light / Dark) app wide.
function ThemePreferenceRunner() {
  useApplyThemePreference();
  return null;
}

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const { session } = useSession();
  const [i18nReady, setI18nReady] = useState(false);
  const ageGate = useAgeGate();
  const [fontLoaded, fontError] = useFonts({
    [DISPLAY_FONT]: require("@/assets/fonts/Fraunces_600SemiBold.ttf"),
  });
  const onTab = useSegments()[0] === "(tabs)";
  const ageConfirmed = ageGate.state === "confirmed";

  useEffect(() => {
    initI18n().then(() => setI18nReady(true));
    // Spec 0103 AC-12: guided places older than 2 hours go when the app starts.
    void sweepGuidedResume();
  }, []);

  // Analytics start only after the age gate is confirmed (spec 0037, AC-15).
  useEffect(() => {
    if (!ageConfirmed) return;
    initAnalytics();
    // Spec 0105 AC-11: a shared link that opened the app before analytics
    // started (cold start, or a fresh install confirming age) is sent now.
    flushPendingLinkOpen();
    if (session?.user.id) {
      identify(session.user.id);
    }
  }, [ageConfirmed, session?.user.id]);

  useEffect(() => {
    ensureAnonymousSession(supabase).catch((error) => {
      console.error("Failed to establish a guest session", error);
    });

    let sawLinkedSession = false;

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "TOKEN_REFRESHED" && session?.user && !session.user.is_anonymous) {
        sawLinkedSession = true;
      }

      if (event === "SIGNED_OUT") {
        if (!sawLinkedSession) {
          // A lapsed anonymous session has no account to sign back into; silently
          // re-bootstrap rather than surface a sign in prompt.
          ensureAnonymousSession(supabase).catch((error) => {
            console.error("Failed to re-establish a guest session", error);
          });
        }
        sawLinkedSession = false;
      }
    });

    return () => subscription.subscription.unsubscribe();
  }, []);

  // These all run side by side, so they add little splash time. A font that
  // fails to load must not hold the app: headings fall back to the system face.
  if (!i18nReady || !ageGate.ready || (!fontLoaded && fontError === null)) {
    return null;
  }

  return (
    <I18nextProvider i18n={i18n}>
      <PersistQueryClientProvider client={queryClient} persistOptions={PERSIST_OPTIONS}>
        <BarRemovalEvictionRunner />
        <ThemePreferenceRunner />
        <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
          <MocktailsOnlyProvider mocktailsOnly={isMocktailsOnly(ageGate.state)}>
            <SearchSortProvider>
              {/* Both overlays sit outside the Stack so they draw above any
                  stack screen, including one opened by a cold start link (AC-11). */}
              <AnimatedSplashOverlay />
              {/* Spec 0106 AC-3: every tab opens on a dark panel, in light too. */}
              <StatusBar style={onTab && ageConfirmed ? "light" : "auto"} />
              <Stack screenOptions={{ headerShown: false }}>
                {/* Declared screens are ordered ahead of the rest, and a cold
                    start with no initial state opens the first one, so the
                    anchor has to lead or the app starts on a modal. */}
                <Stack.Screen name={unstable_settings.anchor} />
                {MODAL_ROUTES.map((name) => (
                  <Stack.Screen key={name} name={name} options={MODAL_SCREEN_OPTIONS} />
                ))}
              </Stack>
              <AgeGateOverlay
                state={ageGate.state}
                onConfirm={ageGate.confirm}
                onDeny={ageGate.deny}
                onMocktails={ageGate.chooseMocktails}
              />
            </SearchSortProvider>
          </MocktailsOnlyProvider>
        </ThemeProvider>
      </PersistQueryClientProvider>
    </I18nextProvider>
  );
}
