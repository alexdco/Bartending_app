import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import {
  createPersistFilter,
  ensureAnonymousSession,
  isDataHoldingQuery,
  isMocktailsOnly,
  RECIPE_DETAIL_PATH,
  type KeyPath,
} from "@bartendingapp/shared";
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
import { currentKeepSet } from "@/offline/keep-set";
import { startOnlineStatus } from "@/offline/netinfo-source";
import { useOfflinePrefetch } from "@/offline/use-offline-prefetch";
import {
  createOwnedAsyncStoragePersister,
  OFFLINE_CACHE_MAX_AGE_MS,
} from "@/offline/query-persister";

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

// Spec 0114 AC-6: NetInfo feeds onlineManager. `networkMode: "always"` keeps
// every query and mutation running offline exactly as before (it fails and
// shows its error state; nothing is paused or queued); the online signal only
// drives the offline UI, the detail query's retry rule, and mutation guards.
startOnlineStatus();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { networkMode: "always" },
    mutations: { networkMode: "always" },
  },
});

// The query keys saved to the phone so they render with no network, even
// after the app is fully closed and reopened. Everything else in the app
// keeps the plain in memory cache.
// "recipes","detail": spec 0114, recently viewed and favorite recipes.
// "bar-service-data", "quick-build-recipe": Bartender Mode (spec 0023 AC-6).
// "glossary": spec 0084 AC-9, read at most once per locale per 24 hours.
// "preferences": the stored theme, so a relaunch opens in it without a flash.
const PERSISTED_KEY_PATHS: readonly KeyPath[] = [
  RECIPE_DETAIL_PATH,
  ["bar-service-data"],
  ["quick-build-recipe"],
  ["glossary"],
  ["preferences"],
];

// Spec 0114 AC-2: a restored entry must outlive the default 5 minute gcTime,
// or an unwatched one is dropped from memory, and then from storage. Infinity,
// not 30 days: a timer past about 24.8 days overflows and fires at once.
// Expiry is the persister's maxAge plus its per recipe filter at restore.
PERSISTED_KEY_PATHS.forEach((queryKey) =>
  queryClient.setQueryDefaults(queryKey, { gcTime: Infinity }),
);

// Stamps every write with the user whose data the cache holds, and removes
// saved recipe details on a sign out or user change (spec 0114 AC-13).
const offlineCache = createOwnedAsyncStoragePersister({ queryClient });

const PERSIST_OPTIONS = {
  persister: offlineCache.persister,
  // Bump this when a persisted query's shape changes incompatibly, so a
  // stale shape from a previous build is never deserialized.
  buster: "offline-cache-v1",
  maxAge: OFFLINE_CACHE_MAX_AGE_MS,
  dehydrateOptions: {
    // Only a query holding data is saved (an offline refetch flips a query
    // that still holds data to "error"), a recipe detail only while its ID
    // is in the keep set, and never a recipe that came back null (AC-4).
    shouldDehydrateQuery: createPersistFilter(
      PERSISTED_KEY_PATHS,
      currentKeepSet,
      isDataHoldingQuery,
    ),
  },
};

// Mounted inside PersistQueryClientProvider so it can call useQueryClient();
// runs on mount and on every foreground while a linked session exists.
function BarRemovalEvictionRunner() {
  useBarRemovalEviction();
  return null;
}

// Spec 0114 AC-5: the daily favorites prefetch, for the user who owns the
// offline cache only.
function OfflinePrefetchRunner() {
  useOfflinePrefetch(offlineCache.owner);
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
      // Spec 0114 AC-13: a sign out or a different user clears saved recipes.
      offlineCache.handleAuthEvent(event, session?.user.id ?? null);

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
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={PERSIST_OPTIONS}
        onSuccess={offlineCache.markRestored}
        onError={offlineCache.markRestored}
      >
        <BarRemovalEvictionRunner />
        <OfflinePrefetchRunner />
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
