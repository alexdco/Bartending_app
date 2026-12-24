"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ensureAnonymousSession } from "@bartendingapp/shared";
import { supabase } from "@/lib/supabase";
import { ConsentBanner } from "@/consent/consent-banner";
import { getCookieConsent, subscribeToConsent } from "@/consent/consent-storage";
import { canShowConsentBanner, canStartAnalytics } from "@/consent/consent-gate";
import { identify, initAnalyticsIfConsented } from "@/analytics/posthog-client";
import { useSession } from "@/auth/use-session";
import { useBarRemovalEviction } from "@/service/use-bar-removal-eviction";
import { AgeGate } from "@/age-gate/age-gate";
import { NavigationHistoryProvider } from "@/components/navigation-history-provider";
import { APP_CONTENT_ID, useAgeGateState, useMocktailsState } from "@/age-gate/age-gate-store";
import { OfflineRegistration } from "@/offline/offline-registration";
import { createPersistFilter, isUserQueryKey, recipeKeepSet } from "@/offline/persist-keys";
import { clearStoredUserQueries, createOwnedIdbPersister } from "@/offline/query-persister";
import { clearPrefetchStamp, useOfflinePrefetch } from "@/offline/use-offline-prefetch";
import { favoriteRecipeIdsQueryKey } from "@/favorites/use-favorites";
import { getRecentlyViewedRecipeIds } from "@/recipes/recently-viewed-storage";

// Offline data (spec 0023 Quick Build AC-6, spec 0086): the queries a
// returning visitor needs with no network survive a closed tab in
// IndexedDB. Only the key paths in src/offline/persist-keys.ts are saved;
// everything else keeps the plain in memory cache. The entry is stamped
// with the user whose data it holds, and user entries are dropped on
// restore when that isn't the signed in user (AC-16).
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/** Bump when a persisted query's shape changes incompatibly (replaces spec 0023's bartender-mode-v2 on web). */
const PERSIST_BUSTER = "offline-v1";

/** Holds the cache's owning user outside React state: it is read only when writing. */
function createCacheOwner() {
  let userId: string | null = null;
  return {
    get: (): string | null => userId,
    set: (next: string | null): void => {
      userId = next;
    },
  };
}

async function readCurrentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

// Spec 0086 AC-13: restored data must outlive the default 5 minute gcTime,
// or it is dropped from memory and then from storage. Infinity, not 30 days:
// TanStack schedules collection with setTimeout, which caps at about 24.8
// days, so a 30 day gcTime overflows and drops unwatched queries at once.
// Storage stays bounded by the persister's maxAge and keep set.
const createQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });

function BarRemovalEvictionRunner() {
  useBarRemovalEviction();
  return null;
}

// Spec 0086 AC-12: saves the 50 most recent favorites for offline use.
function OfflinePrefetchRunner({ userId }: { userId: string | null }) {
  useOfflinePrefetch(userId);
  return null;
}

// The cookie consent banner waits until the age gate is confirmed (or the
// route is exempt), so an under age visitor is never asked to opt in to
// analytics (spec 0037, AC-15). Never in mocktails only mode, including on
// exempt routes like /privacy (spec 0063, AC-13).
function GatedConsentBanner() {
  const state = useAgeGateState();
  const mocktails = useMocktailsState();
  return canShowConsentBanner(state, mocktails) ? <ConsentBanner /> : null;
}

// Every page part sits inside #app-content so the age gate can make it
// inert; the gate itself renders after it, outside the inert subtree.
function AppContent({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div id={APP_CONTENT_ID} className="flex flex-1 flex-col">
        <NavigationHistoryProvider>{children}</NavigationHistoryProvider>
      </div>
      <AgeGate />
      <GatedConsentBanner />
    </>
  );
}

function subscribeNever() {
  return () => {};
}

// @supabase/supabase-js's old localStorage format stores the session under a
// key shaped "sb-<project-ref>-auth-token"; without this one time step,
// every existing visitor's anonymous session (and the pantry/favorites/
// ratings/comments tied to its user_id) becomes unreachable the moment the
// browser client starts reading cookies instead of localStorage, since
// ensureAnonymousSession would silently mint a brand new anonymous user.
function carryOverLegacySession() {
  const legacyKey = Object.keys(window.localStorage).find(
    (key) => key.startsWith("sb-") && key.endsWith("-auth-token"),
  );
  if (!legacyKey) return; // nothing to carry over, e.g. a first time visitor

  try {
    const stored = JSON.parse(window.localStorage.getItem(legacyKey) ?? "null");
    if (stored?.access_token && stored?.refresh_token) {
      supabase.auth.setSession({
        access_token: stored.access_token,
        refresh_token: stored.refresh_token,
      });
    }
  } finally {
    window.localStorage.removeItem(legacyKey);
  }
}

// True only once mounted in a real browser, matching consent-banner.tsx's
// established pattern for this: the server snapshot is always false, so SSR
// and Next's static prerender pass agree, and the client re-renders true
// right after hydration with no cascading setState-in-effect (avoids the
// react-hooks/set-state-in-effect lint rule this repo enforces).
function useHasMounted() {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  const { session, isLoading: sessionLoading } = useSession();
  const lastUserIdRef = useRef<string | null | undefined>(undefined);
  // The user whose data the in memory cache holds, stamped on every write.
  const [cacheOwner] = useState(createCacheOwner);
  const [persistOptions] = useState(() => ({
    persister: createOwnedIdbPersister({
      getOwner: cacheOwner.get,
      readCurrentUserId,
      onRestoredOwner: cacheOwner.set,
    }),
    buster: PERSIST_BUSTER,
    maxAge: THIRTY_DAYS_MS,
    dehydrateOptions: {
      shouldDehydrateQuery: createPersistFilter(() =>
        recipeKeepSet(
          getRecentlyViewedRecipeIds(),
          queryClient.getQueryData<string[]>(favoriteRecipeIdsQueryKey),
        ),
      ),
    },
  }));

  // PersistQueryClientProvider doesn't establish its QueryClient context
  // synchronously on Next.js's server-executed static prerender pass, so any
  // descendant "use client" component calling useQueryClient/useQuery there
  // throws ("No QueryClient set") even though everything works fine once
  // hydrated in a real browser. A plain QueryClientProvider (used until the
  // client has mounted) doesn't have this problem, so it's the SSR/prerender
  // fallback; the same queryClient instance is reused for both so no state
  // or in-flight query is lost when persistence takes over post-mount.
  const hasMounted = useHasMounted();

  // Shared-terminal cache safety (spec 0023's cross child contract, widened
  // by spec 0086 AC-16): every user entry is removed from memory and from
  // IndexedDB on sign out and whenever the signed in user changes, so a
  // departing bartender's data is never shown to the next person on the
  // same browser. Public recipe details are kept. Waits for the first
  // session read, so the initial null never counts as a change.
  useEffect(() => {
    if (sessionLoading) return;
    const currentUserId = session?.user.id ?? null;

    if (lastUserIdRef.current === undefined) {
      lastUserIdRef.current = currentUserId;
      return;
    }

    if (lastUserIdRef.current !== currentUserId) {
      queryClient.removeQueries({ predicate: (query) => isUserQueryKey(query.queryKey) });
      cacheOwner.set(currentUserId);
      void clearStoredUserQueries(currentUserId);
      if (lastUserIdRef.current !== null) clearPrefetchStamp(lastUserIdRef.current);
      lastUserIdRef.current = currentUserId;
    }
  }, [sessionLoading, session?.user.id, queryClient, cacheOwner]);

  // Spec 0063 AC-13: no PostHog init in mocktails only mode, even when
  // consent was stored on an earlier visit (consent outlives the tab's mode).
  const mocktails = useMocktailsState();

  useEffect(() => {
    const start = () =>
      initAnalyticsIfConsented(canStartAnalytics(getCookieConsent() !== null, mocktails));
    start();
    return subscribeToConsent(start);
  }, [mocktails]);

  useEffect(() => {
    if (session?.user.id) {
      identify(session.user.id);
    }
  }, [session?.user.id]);

  useEffect(() => {
    let sawAnySession = false;
    let sawLinkedSession = false;
    let bootstrapping = false;

    const bootstrapGuestSession = () => {
      if (bootstrapping) {
        return;
      }
      bootstrapping = true;
      ensureAnonymousSession(supabase)
        .catch((error) => {
          console.error("Failed to establish a guest session", error);
        })
        .finally(() => {
          bootstrapping = false;
        });
    };

    carryOverLegacySession();
    bootstrapGuestSession();

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) {
        sawAnySession = true;
      }

      if (event === "TOKEN_REFRESHED" && session?.user && !session.user.is_anonymous) {
        sawLinkedSession = true;
      }

      if (event === "SIGNED_OUT") {
        // A lapsed anonymous session has no account to sign back into; silently
        // re-bootstrap rather than surface a sign in prompt. Skip the very first
        // SIGNED_OUT before any session has been observed - that's just the
        // client reporting "nothing yet" while sign-in is already in flight.
        if (sawAnySession && !sawLinkedSession) {
          bootstrapGuestSession();
        }
        sawLinkedSession = false;
      }
    });

    return () => subscription.subscription.unsubscribe();
  }, []);

  if (!hasMounted) {
    return (
      <QueryClientProvider client={queryClient}>
        <AppContent>{children}</AppContent>
      </QueryClientProvider>
    );
  }

  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <BarRemovalEvictionRunner />
      <OfflinePrefetchRunner userId={session?.user.id ?? null} />
      <OfflineRegistration />
      <AppContent>{children}</AppContent>
    </PersistQueryClientProvider>
  );
}
