# Verify: Offline recipe reading on mobile · spec 0114 · updated 2027-01-01
_Steps derived from spec 0114 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Milestones 1 (thin thread) and 2 (keep set and owner stamp) so far; later milestones append here._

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

## Acceptance-criteria coverage
- AC-1: deep link restart steps · AC-2: expiry unit test and value sourcing step · AC-3: refetch and guided steps · AC-6: never opened, captive portal, other screens, unit test · AC-7: banner, screen reader, locale steps · AC-4: milestone 2 pruning, locale, and kill steps · AC-13: milestone 2 sign out, switch, null session, upgrade, and expired token steps · AC-14: storage failure and old key steps · AC-17: web tests and typechecks
- Still owed by later milestones: AC-5, AC-8 to AC-12, AC-15, AC-16
