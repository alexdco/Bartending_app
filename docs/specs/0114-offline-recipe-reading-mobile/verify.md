# Verify: Offline recipe reading on mobile · spec 0114 · updated 2027-01-01
_Steps derived from spec 0114 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Milestones 1 (thin thread), 2 (keep set and owner stamp), and 3 (offline recipe screen and Home saved list) so far; later milestones append here._

## UI / manual (Android emulator, Expo Go, then a dev client build)
- [ ] Online, open a recipe by deep link (`exp://127.0.0.1:8081/--/recipe/<id>`) → it renders, no offline banner → AC-1, AC-7
- [ ] Wait about 5 seconds, press Home, `am force-stop host.exp.exponent`, `cmd connectivity airplane-mode enable`, open the same deep link → the recipe renders from saved data with "You're offline. Showing saved copies." above it, and no spinner → AC-1, AC-7 (proven 2027-01-01 with the Negroni)
- [ ] Offline, a recipe ID never opened on this phone → fails at once (today's error state until milestone 3 adds Not available offline), no long retry wait → AC-6
- [ ] With a recipe on screen, turn on airplane mode and pull to refetch or background and foreground the app → the recipe stays on screen, the banner appears; turn airplane mode off → the banner goes and the recipe refetches → AC-3, AC-6, AC-7
- [ ] Open Make it mode on a saved recipe, go offline, force a refetch → guided mode keeps the recipe, no error state → AC-3
- [ ] Captive portal case: Wi-Fi connected but `isInternetReachable` false → the banner shows → AC-6
- [ ] iOS: with VoiceOver on, going offline on the recipe screen announces the banner text once; Android TalkBack reads it through the polite live region → AC-7
- [ ] Switch the app to another language and go offline → the banner reads in that language (all nine locales) → AC-7
- [ ] Any other screen (search, comments) offline → shows its error state exactly as before, nothing paused or queued → AC-6

## Value sourcing
- [ ] Which details are saved: open 3 recipes, inspect the `offlineQueryCache` entry → only `["recipes","detail",id,locale]` keys for recently viewed IDs, plus `bar-service-data`, `quick-build-recipe`, `glossary`, `preferences`; no search or list keys → AC-4 seed, AC-1
- [ ] Saved at time: a stored detail with `dataUpdatedAt` 31 days ago is dropped at restore, one from yesterday stays (unit test in `packages/shared/src/offlineCache.test.ts`) → AC-2
- [ ] Online or offline: flip `isConnected` and `isInternetReachable` in NetInfo and confirm `useIsOnline()` follows (unit test `apps/mobile/src/offline/online-status.test.ts` covers the rule) → AC-6
- [ ] Owner stamp: the stored entry's `userId` equals the session user, and stays set (not `null`) across a restart before the session loads → AC-13 seed

## Commands
- [ ] `pnpm exec vitest run packages/shared/src/offlineCache.test.ts packages/shared/src/guidedLoad.test.ts apps/mobile/src/offline apps/web/src/offline` → all pass → AC-2, AC-3, AC-6, AC-17
- [ ] `pnpm test` → all pass (4186 tests on 2027-01-01), web's offline tests unchanged → AC-17
- [ ] `pnpm --filter mobile typecheck`, `pnpm --filter web typecheck`, `pnpm --filter @bartendingapp/shared typecheck` → clean → AC-17
- [ ] Size: 70 recipe details plus two glossaries serialize to about 443 KB (measured 2027-01-01), under the 1.5 MB limit → invariant
- [ ] Storage failure: mock `AsyncStorage.setItem` to throw → the app keeps working online and `[offline] persist-write failed` logs once per session → AC-14
- [ ] After an upgrade from the old build, the `bartenderModeQueryCache` entry is gone and `offlineQueryCache` exists → AC-14

## Milestone 2: keep set and owner stamp
- [ ] Open 25 recipes online, then inspect `offlineQueryCache` → only the 20 most recent recipe details stay (plus favorites once milestone 4 writes `offlineFavorites`) → AC-4
- [ ] Open a recipe in Spanish, switch to English and open it again → the entry holds only the English copy of that ID → AC-4
- [ ] Open a recipe and kill the app at once (`am force-stop`), reopen offline → it is still saved and renders → AC-4
- [ ] Cold start with slow storage → no saved detail is pruned before both the recently viewed and `offlineFavorites` lists have loaded → AC-4
- [ ] User A saves recipes, then signs out while a throttled write is pending → no A recipe detail is in memory or in `offlineQueryCache`, and `offlineFavorites:<A>` is gone → AC-13
- [ ] User A saves recipes, the app is closed, the stored session is switched to user B, reopen → the A details are dropped before Home renders → AC-13
- [ ] A null `INITIAL_SESSION` (no readable session) → saved details stay, the stored `userId` is not overwritten with `null` → AC-13
- [ ] A guest upgrades to an account (same user ID) → nothing is removed → AC-13
- [ ] Restart offline with an expired token → saved copies show at once, no wait of about 30 seconds for a token refresh → AC-13
- [ ] Owner source: `readStoredUserId()` returns the user ID from `sb-<ref>-auth-token` (unit tests for `supabaseAuthStorageKey` and `userIdFromStoredSession` in `packages/shared/src/offlineCache.test.ts`) → AC-13
- [ ] `pnpm exec vitest run packages/shared/src/offlineCache.test.ts` → the `keepNewestLocalePerRecipe`, `ownerChange`, and `parseOfflineFavorites` tests pass → AC-4, AC-13

## Milestone 3: offline recipe screen and Home saved list
- [ ] Offline, open a saved recipe → photo, name, glass, credit, strength line, TheCocktailDB credit, ingredients with unit and batch controls, mocktail swaps, method, instructions with glossary links, Make it, flavor profile, notes, food pairings, allergens, and Share all show → AC-8
- [ ] Same screen offline → Add to party, the journal panel, rating, similar recipes, recommendations, comments, the version picker, Make my version, and Save as version are gone; the creator line and the "based on" line are plain text, not tappable → AC-8
- [ ] Offline, tap the heart, Save to collection, Add to pantry, and Add to list → nothing happens; TalkBack (or VoiceOver) reads "Unavailable offline" for each; the pantry and list buttons show disabled whether or not the item is owned → AC-9
- [ ] Offline, a direct `mutate` on the favorite, pantry, shopping list, or collection toggle hook → rejects with the shared offline error and the optimistic change rolls back; nothing runs when the network returns → AC-9
- [ ] Favorite a recipe on web, then reconnect the phone with that recipe open → the heart updates from the refetched `isFavorited` → AC-9
- [ ] Offline, deep link to a recipe never opened on this phone → "Not available offline" with "Open this recipe once with a connection to save it." and a button that lands on Home, no spinner → AC-10
- [ ] Offline, deep link to `/recipe/<never opened id>/make` → the same Not available offline state in guided mode; `/recipe/<saved id>/make` opens guided mode from the saved copy → AC-10
- [ ] Offline, a hidden duplicate whose current locale copy is `null` → Not available offline, no redirect lookup and no error state → AC-10
- [ ] Online, a failed load (airplane mode off, server blocked) → today's error state with Retry, never another locale's copy → AC-10, AC-11
- [ ] Save a recipe in Spanish, switch the app to English, go offline, open it → the Spanish copy shows with the banner, and glossary links follow Spanish (its `instructionsLocale`) → AC-11
- [ ] Locale source: a recipe saved only in French, app in Japanese → the French copy; saved in English and French → the English copy (unit tests for `pickSavedDetail` in `packages/shared/src/offlineCache.test.ts`) → AC-11
- [ ] Offline, open Home → the banner, then "Saved for offline" right under the top panel: recently viewed first, then favorites, each with its photo or the glyph; tapping one opens it → AC-7, AC-12
- [ ] Offline in mocktails only mode → recipes whose `mocktailSafe` is false are left out of the list → AC-12
- [ ] Offline on a fresh install with nothing saved → "Nothing saved yet. Recipes you open with a connection are saved here." → AC-12
- [ ] Online → the Saved for offline section and the banner are gone; Home's other sections behave as before → AC-12
- [ ] Order source: `savedRecipeList` unit tests (recent, then favorites, then other saved, once each; locale fallback; mocktails filter) pass → AC-12
- [ ] Switch the app to each of the nine languages → the new offline strings (unavailable, not available title and body, the button, the heading, the empty state) read in that language, and the key coverage test passes → AC-16 (strings for this milestone)

## Milestone 4: favorites prefetch and analytics
- [ ] Sign in as an account with 60 favorites, none opened on this phone; open the app online and wait about 10 seconds; kill it, airplane mode, reopen → the 50 newest favorites are under Saved for offline and open with photos and glossary links; the older 10 are not → AC-5
- [ ] After a run, read `offlineFavorites:<userId>` in AsyncStorage → 50 IDs newest first and a `fetchedAt` timestamp → AC-5
- [ ] With `fetchedAt` under 24 hours old, background and foreground the app → no `fetch_recipe_detail` requests → AC-5
- [ ] Foreground twice within 3 seconds, or while a run is going → only one run happens → AC-5
- [ ] Cut the network partway through a run → no `fetchedAt` written, `[offline] prefetch failed` logged once, the next eligible foreground runs again → AC-5, AC-14
- [ ] Hide a favorited recipe on the server, set `fetchedAt` back 25 hours, let a run happen → that recipe leaves the cache and Saved for offline → AC-5
- [ ] A saved favorite 8 days old and one 1 day old, then a run → only the 8 day old one is fetched again (also the `idsDueForPrefetch` unit test in `packages/shared/src/offlineCache.test.ts`) → AC-5
- [ ] A guest session with favorites → the prefetch runs for the guest too → AC-5
- [ ] Switch the app language, then the next due run → the new language's copies replace the old ones → AC-5, AC-4
- [ ] A user with zero favorites → one run writes `{ ids: [], fetchedAt }` and fetches no details → AC-5
- [ ] Offline, open a saved recipe from recently viewed → after reconnecting, PostHog has one `offline_recipe_opened` with `source: "recent"`, `locale_fallback: false`, `platform: "android"` → AC-15
- [ ] Offline, open a recipe saved only by the prefetch → `source: "favorite"`; one opened through the locale fallback → `locale_fallback: true` → AC-15
- [ ] Open a recipe online, then go offline while it is on screen → no event → AC-15
- [ ] `pnpm exec vitest run apps/mobile/src/i18n packages/shared/src/analytics.test.ts` → the key coverage test and the `offline_recipe_opened` builder tests pass → AC-15, AC-16

## Acceptance-criteria coverage
- AC-1: deep link restart steps · AC-2: expiry unit test and value sourcing step · AC-3: refetch and guided steps · AC-6: never opened, captive portal, other screens, unit test · AC-7: banner, screen reader, locale steps · AC-4: milestone 2 pruning, locale, and kill steps · AC-13: milestone 2 sign out, switch, null session, upgrade, and expired token steps · AC-8: milestone 3 shown and hidden sections steps · AC-9: milestone 3 disabled controls, mutation guard, and heart sync steps · AC-10: milestone 3 not available, guided, redirect, and online error steps · AC-11: milestone 3 locale fallback steps · AC-12: milestone 3 Home list, mocktails, empty, and online steps · AC-14: storage failure and old key steps · AC-17: web tests and typechecks
- AC-5: milestone 4 prefetch, interval, one run, failure, removal, 7 day refresh, guest, locale, and zero favorites steps · AC-15: milestone 4 recent, favorite, fallback, and already open steps · AC-16: milestone 3 nine languages step and milestone 4 key coverage test
