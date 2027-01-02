# 0114. Offline recipe reading on mobile

**Date**: 2027-01-01
**Status**: In Progress

## Summary

The mobile app keeps recently opened recipes, plus your 50 most recent favorites, readable with no signal, even after the app is closed and reopened. It does this by extending the saved query cache the app already keeps on the phone (TanStack Query's AsyncStorage persister), so recipes last 30 days, and by adding a reliable online or offline signal (NetInfo). Offline, the recipe screen shows the saved copy with a slim "showing saved copies" banner, hides the parts that need the network, disables edits, and Home lists what is saved. The pure rules behind this move from the web app into `packages/shared`, so web and mobile share one copy.

## Requirements

**User stories**:
- As a bartender behind a bar with no signal, I want a recipe I opened earlier to still open on my phone, so I can make the drink.
- As a user with favorites, I want my favorites readable offline even if I never opened them on this phone, so my go to drinks are always there.
- As a user offline, I want to see which recipes I can open, so I don't have to guess.
- As someone sharing a phone, I want another account's saved recipes never to show up as mine.

**Acceptance criteria**:
- **AC-1**: Opening a recipe online saves its detail under `["recipes","detail",id,locale]` in the persisted cache. After the app is fully closed and reopened with no network, that recipe opens (from Home's saved list, AC-12, or a deep link) and renders from saved data, never a spinner, while its `dataUpdatedAt` (when its data was last fetched) is within 30 days.
- **AC-2**: The persister's `maxAge` is 30 days. TanStack checks `maxAge` against the whole snapshot's last write, so restore also drops any single recipe detail whose `dataUpdatedAt` is older than 30 days. A `gcTime` (how long an unused query stays in memory) of `Infinity` is set with `queryClient.setQueryDefaults` on every persisted key path (`["recipes","detail"]`, `bar-service-data`, `quick-build-recipe`, `glossary`, `preferences`), so a restored entry is not dropped from memory, and then from storage. It is `Infinity`, not 30 days, because a timer longer than about 24.8 days overflows and drops the query at once (web's `providers.tsx` hit the same limit). Every other query keeps the default `gcTime`.
- **AC-3**: The recipe screen, and the guided Make it mode loader (`packages/shared/src/guidedLoad.ts`), render the recipe whenever they hold one: they check for data before `error`, so a failed refetch never replaces a recipe already on screen. The error state shows only when there is no recipe data at all and the app is online (AC-10 covers offline). The recipe detail query sets `refetchOnReconnect: true` (with `networkMode: "always"` TanStack turns it off by default), so a saved copy refreshes when the network returns.
- **AC-4**: A recipe detail is saved only while its ID is in the keep set: the recently viewed list (up to 20, `RECENTLY_VIEWED_CAP`) plus the stored offline favorites list (up to 50, AC-5). Only one locale per recipe is saved: the copy with the newest `dataUpdatedAt` replaces older copies of the same ID. A detail whose data is `null` (recipe not found) is never saved. No other `recipes` key (search, lists) is saved. Until both lists have loaded from AsyncStorage after startup, no saved detail is pruned. `recordRecentlyViewedRecipe` updates the in memory keep set before its existing invalidation runs, so a recipe opened and then followed at once by killing the app is still saved.
- **AC-5**: Once per 24 hours per user, 3 seconds after the app opens or returns to the foreground, when restore has finished (`useIsRestoring()` is false), NetInfo has reported at least once and reads online, a session exists, and no run is already going, the app runs the favorites prefetch. It fetches the favorite IDs (newest first, `fetchFavoriteRecipeIds`) and writes the first 50 to the `offlineFavorites:<userId>` AsyncStorage entry before fetching any detail (zero favorites writes `ids: []` and stops). For each of those 50 that is not saved, or whose saved copy is older than 7 days, it calls `queryClient.fetchQuery` with `recipeDetailQueryKey(id, locale)` (current locale, `retry: 1`), 4 at a time. A detail that comes back `null` (recipe removed or hidden) is removed from the cache. It then prefetches the glossary for the active locale and the photos to the disk cache (`Image.prefetch(urls, "disk")`). The run counts as finished once every detail fetch has been attempted, and only then is `fetchedAt` written. Photo and glossary failures don't count against that. A failure is silent to the user, reported once per session (AC-14), and retried at the next eligible time. Guests (anonymous sessions) with favorites are included. After a locale change, the next run fetches the new locale's copies, which replace the old ones (AC-4).
- **AC-6**: NetInfo (`@react-native-community/netinfo`) drives TanStack's `onlineManager`. The app counts as offline when NetInfo reports `isConnected === false` or `isInternetReachable === false` (a `null` reachability counts as online). The QueryClient default `networkMode` is `"always"` for queries and mutations, so every screen outside this feature fails and shows its error state offline exactly as it does today, and nothing is paused or queued. The recipe detail query uses `retry: false` while offline, so a recipe with no saved copy reaches AC-10 or AC-11 at once instead of after the default retries.
- **AC-7**: While offline, the recipe screen and Home show a slim banner, "You're offline. Showing saved copies." (the same wording as web spec 0086 AC-9, in each locale). It uses `accessibilityLiveRegion="polite"` on Android and `AccessibilityInfo.announceForAccessibility` on iOS when it appears. It disappears when the app is back online.
- **AC-8**: Offline, a saved recipe shows: photo (from the disk cache, else the existing glyph fallback), name, glass, credit text, the strength line, the TheCocktailDB credit, ingredients with measures and the unit and batch controls, mocktail swaps (from the saved data, with no pantry match), method, instructions with glossary links (when the glossary for the copy's `instructionsLocale` is saved), guided Make it mode, flavor profile, drink style and tip notes, food pairings, allergens, and the Share button. Hidden while offline: Add to party, the journal panel, rating, similar recipes, recommendations, comments, and the version picker (the base recipe shows). The creator page link and the "based on" link render as plain text (not tappable) while offline.
- **AC-9**: Offline, the favorite heart, Save to collection, Add to pantry, and Add to shopping list render disabled with the accessible label "Unavailable offline". The pantry and shopping list buttons show that label whether or not the item is owned, since pantry and list data aren't saved (feature 155). The heart shows the saved `isFavorited`. `RecipeDetailHeader` syncs its local heart state from the `recipe.isFavorited` prop when it changes, so the refetch on reconnect corrects it. The mutation hooks also refuse to run while `onlineManager.isOnline()` is false: a guard at the start of `mutationFn` rejects with the shared offline error, so an optimistic change rolls back. No mutation runs or queues offline.
- **AC-10**: Offline, a recipe with no saved copy in any locale shows a "Not available offline" state ("Open this recipe once with a connection to save it.") with a button to Home's saved list, never a spinner. This also covers the offline redirect case (the current locale's data is `null`, and the duplicate redirect lookup can't run), and a guided Make it mode deep link with no saved copy. A guided deep link with a saved copy uses it. Online, a failed load keeps today's error state with Retry.
- **AC-11**: Offline only, when the current locale has no saved copy of a recipe, the screen uses a saved copy in English if one exists, else a saved copy in any other locale (`pickSavedDetail`). It shows with the banner as usual. Glossary links follow that copy's `instructionsLocale`. Online, an error never falls back to another locale, so Retry stays visible.
- **AC-12**: While offline, Home shows a "Saved for offline" section at the top: one entry per saved recipe (name and photo via `pickSavedDetail`, the glyph fallback when there's no photo), in recently viewed order first, then favorites order. The section waits for the keep set snapshot to load before it orders entries. In mocktails only mode it leaves out recipes whose `mocktailSafe` is false. Each entry opens the recipe screen. With nothing saved it reads "Nothing saved yet. Recipes you open with a connection are saved here." The section is hidden online. Home's other sections behave as today.
- **AC-13**: The persisted entry carries the ID of the user who owns it. At restore, the current user ID is read from the stored Supabase session in AsyncStorage without a token refresh (never by awaiting `getSession()`, which can retry a refresh offline for about 30 seconds). When that user differs from the stamp, every saved recipe detail is removed (in memory and on disk) before any screen reads it. When no user can be read, saved details are kept, the stored stamp is kept on every write (never overwritten with `null`), and the check runs again at the first auth event. Only `SIGNED_OUT`, or an auth event carrying a non null user ID that differs from the stamp, clears. A null `INITIAL_SESSION` does not. On a clear, saved recipe details and the previous user's `offlineFavorites:<userId>` entry are removed from memory and disk, any pending throttled write is cancelled first, and writes run one at a time, so an old write can't put the previous user's data back. A guest who upgrades to an account keeps the same ID, so nothing is removed. Quick Build and bar data handling is unchanged.
- **AC-14**: The persister writes one AsyncStorage entry, `offlineQueryCache`, throttled to at most one write per second (leading and trailing, one write in flight at a time), and removes the old `bartenderModeQueryCache` entry once. A read or write failure (storage full, corrupt entry) leaves the app working online with no persistence, and is reported through one `reportOfflineError(kind)` function at most once per session per kind (`persist-read`, `persist-write`, `prefetch`).
- **AC-15**: When the recipe screen's first render with recipe data happens while offline, the app sends one `offline_recipe_opened` PostHog event for that screen open with `recipe_id`, `source` (`recent` when the ID is in recently viewed, else `favorite`), `locale_fallback` (true when AC-11 applied), and `platform` (`ios` or `android`). Going offline while a recipe is already open sends nothing. PostHog queues the event until the app is online.
- **AC-16**: Every new user facing string (banner, saved list heading and empty state, not available state, "Unavailable offline") comes from i18next, with keys in all nine locales, and the key coverage test passes.
- **AC-17**: The pure rules (the key path matcher, keep set, owner restore filter, prefetch due check and batching, and the offline error and guard) live once in `packages/shared`. Web imports them from there with its behavior and its tests unchanged.

## Decision

**Chosen option**: Option 1: Extend the existing mobile query persister.

Mobile adds `["recipes","detail"]` to the AsyncStorage persister it already runs, with a 30 day lifetime, a keep set, an owner stamp, a daily favorites prefetch, and a NetInfo signal wired into `onlineManager`, reusing web's pure rules from `packages/shared`.

**Implementation skills**: `tanstack-query` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-query/`) · `expo-data-fetching` (`expo/skills`, `.claude/skills/expo-data-fetching/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.claude/skills/react-native-best-practices/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.claude/skills/posthog-instrumentation/`)

**Calls made in the spec** (pick, why, runner up):
- **Where the pure rules live**: move web's `apps/web/src/offline/persist-keys.ts`, the pure parts of `offline-prefetch.ts`, and `offline-guard.ts` into `packages/shared/src/offlineCache.ts`, parameterized by key paths. Why: AGENTS.md puts non UI logic once in `packages/shared`, and mobile needs the same rules. Runner up: copy them into `apps/mobile` (faster, but two copies drift).
- **Owner stamp storage**: a custom persister (mirroring web's `createOwnedIdbPersister`) that stores `{ client, userId }` in the single AsyncStorage entry. Why: the stamp and the data are written together, so they can never disagree. Runner up: a separate owner key next to `createAsyncStoragePersister` (two writes that can fall out of step).
- **New storage key instead of only a buster bump**: `offlineQueryCache`, with the old entry removed once. Why: the stored shape changes (the owner wrapper), and a new key avoids parsing the old shape at all. Runner up: keep the key and bump the buster to `bartender-mode-v4` (works, but the restore must tolerate both shapes).
- **`gcTime: Infinity` per persisted key path**, not app wide. Why: a long `gcTime` on every query would keep every search, comment list, and image query in memory for the whole session, and any value past about 24.8 days overflows the timer. Expiry is handled by `maxAge` plus the per recipe `dataUpdatedAt` filter at restore. Runner up: a global `gcTime: Infinity` (web's choice, simpler, more memory on long sessions).
- **Unknown user at restore keeps details**, unlike web, which drops user data when no session can be read. Why: on mobile a token that expired offline can leave no readable user. Dropping then would empty the saved recipes exactly when they're needed. The heart is disabled offline and the online refetch corrects per user fields. The user ID is read from the stored session without a refresh, so restore never waits on the network. Runner up: drop, as web does (safer for the heart, but it breaks offline reading after a long time offline).
- **One locale per saved recipe**. Why: it caps the entry at 70 details whatever the language history, which keeps the single AsyncStorage row small. Runner up: keep every locale (a better locale fallback, with no size bound).
- **Saved favorites refresh after 7 days** in the daily run. Why: removed or hidden recipes and changed details don't linger for a month. Runner up: never refresh (fewer reads, staler data).
- **Reachability**: `isInternetReachable === false` counts as offline. Why: bar Wi-Fi with a captive portal reports connected but unreachable. Runner up: `isConnected` only (misses the captive portal case).
- **Prefetch concurrency** of 4 and a 3 second delay after open or foreground. Why: it stays off the startup path and keeps bursts small on bad cellular. Runner up: sequential (slower, gentler).
- **Error reporting**: `reportOfflineError` logs with `console.error` and a `TODO: report to Sentry`, matching the existing mobile pattern (`use-glossary.ts`), because Sentry isn't installed on mobile yet. Runner up: wire Sentry now (out of scope, see Follow-up).
- **Recently viewed recording stays where it is** (`RecommendationsSection` calls `recordRecentlyViewedRecipe` online). A recipe opened offline therefore doesn't move up the recent list. Why: that is harmless and keeps this change small. The in memory keep set snapshot (AC-4) must update whenever `recordRecentlyViewedRecipe` runs.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (on the device only; no Postgres change):

| Store | Key | Holds | Written when | Limit / expiry | Removed on sign out or user change |
|---|---|---|---|---|---|
| AsyncStorage `offlineQueryCache` (one entry, `{ client, userId }`, AC-13, AC-14) | `["recipes","detail",id,locale]` | `RecipeDetail` (non null) | recipe screen fetch (AC-1); favorites prefetch (AC-5) | 30 days from its `dataUpdatedAt` (filtered at restore; `gcTime: Infinity`); only IDs in the keep set, one locale per ID (AC-4) | yes (AC-13) |
| | `bar-service-data`, `quick-build-recipe`, `glossary`, `preferences` prefixes | as today (spec 0023, spec 0084) | as today | 30 days (was 24 hours) | as today |
| AsyncStorage `offlineFavorites:<userId>` | | `{ ids: string[] (max 50, newest first), fetchedAt: ISO string \| null }` | IDs at the start of a prefetch run, `fetchedAt` at its end (AC-5) | replaced each run | yes, the previous user's entry |
| AsyncStorage recently viewed (existing, `recently-viewed-storage.ts`) | | up to 20 IDs | unchanged | unchanged | unchanged |
| expo-image disk cache (existing) | image URL | recipe photos | on view; favorites photos during prefetch (AC-5) | OS managed | no |
| Old AsyncStorage `bartenderModeQueryCache` | | spec 0023's persisted cache | never again | removed once (AC-14) | n/a |

**Relationships**: each saved detail belongs to the owner stamped on the entry (N details to 1 owner). The keep set is derived: recently viewed IDs plus `offlineFavorites.ids`. A saved detail whose ID leaves the keep set is dropped at the next write.

**Module layout**:

| Module | Where | What |
|---|---|---|
| `offlineCache.ts` | `packages/shared/src/` | pure: `matchesKeyPaths`, `recipeKeepSet`, `createPersistFilter(paths, getKeepSet, isSaveable)`, `restorableClient(stored, currentUserId, userPaths, { dropWhenUnknown })`, `isPrefetchDue`, `prefetchedFavoriteIds`, `idsMissingDetail`, `inBatches`, `offlineError`, `isOfflineError`, `whenOnline`, `pickSavedDetail(entries, locale)`, `savedRecipeList(entries, recentIds, favoriteIds, locale, mocktailsOnly)`. Web's `persist-keys.ts` and the pure half of `offline-prefetch.ts` and `offline-guard.ts` re-export or import from here (AC-17) |
| `query-persister.ts` | `apps/mobile/src/offline/` | the owned AsyncStorage persister: throttled writes, one write in flight at a time, restore with the owner filter and the per recipe expiry filter, old key removal, `clearStoredRecipeDetails(nextOwner)` (cancels the pending write first), `readStoredUserId()` (reads the Supabase session entry from AsyncStorage, no refresh) |
| `online-status.ts` | `apps/mobile/src/offline/` | NetInfo to `onlineManager` wiring; `useIsOnline()` via `useSyncExternalStore` on `onlineManager.subscribe` |
| `keep-set.ts` | `apps/mobile/src/offline/` | module level snapshot of recently viewed IDs and `offlineFavorites` IDs, `loaded` flag, updated by `recordRecentlyViewedRecipe` and the prefetch |
| `use-offline-prefetch.ts` | `apps/mobile/src/offline/` | AC-5 runner, mounted in `_layout.tsx` next to `BarRemovalEvictionRunner` |
| `offline-banner.tsx`, `offline-not-available.tsx`, `saved-for-offline-section.tsx`, `report-offline-error.ts` | `apps/mobile/src/offline/` | AC-7, AC-10, AC-12, AC-14 |
| `use-recipe-detail.ts` | `apps/mobile/src/recipes/` | adds the AC-11 fallback: only while offline and the current locale query has no data, read the best saved copy with `pickSavedDetail`; `retry: false` while offline; `refetchOnReconnect: true` |
| `guidedLoad.ts` | `packages/shared/src/` | checks for data before `error` (AC-3), used by both apps |
| `recipe-detail-header.tsx` | `apps/mobile/src/recipes/` | syncs the heart state from `recipe.isFavorited` when it changes (AC-9) |

**State transitions** (per recipe on the recipe screen):
`online with data` → (refetch fails, or NetInfo reports offline) → `offline, saved copy` (banner, hidden sections, disabled edits) → (online again) → `online with data` (refetch on reconnect). `no data` + offline → `not available offline` (AC-10); `no data` + online + error → today's error state. The persisted entry: `empty` → `restoring` (owner filter) → `restored` → `writing` (throttled) on each cache change.

**Interface surface** (no new HTTP API; the surfaces are client modules and existing RPCs):

| Surface | Kind | Key inputs | Key outputs | Auth | Key errors / fallbacks |
|---|---|---|---|---|---|
| `fetch_recipe_detail` RPC (existing, `fetchRecipeDetail`) | Supabase RPC | `p_id`, `p_locale` | `RecipeDetail \| null` | anon or user session | offline: fails; screen uses saved copy (AC-3, AC-11) or AC-10 state |
| `fetchFavoriteRecipeIds` (existing) | Supabase select, `created_at` desc | session | `string[]` | session required | failure: prefetch stops, reported (AC-5, AC-14) |
| persister `restoreClient` | client | stored entry, current user ID from `readStoredUserId()` | filtered `PersistedClient` | n/a | read failure: `undefined`, reported `persist-read` |
| persister `persistClient` | client | `PersistedClient`, owner from the session hook | AsyncStorage write | n/a | write failure: reported `persist-write` |
| `useIsOnline()` | hook | NetInfo state via `onlineManager` | boolean | n/a | NetInfo unavailable: reads online (today's behavior) |
| `useSavedRecipes()` | hook | query cache (`["recipes","detail"]`), keep set snapshot, locale, mocktails mode | ordered `{ id, name, imageUrl }[]` | n/a | none saved: empty state (AC-12) |
| `track("offline_recipe_opened", …)` | PostHog | see AC-15 | event | after age gate | queued offline by PostHog |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Save a detail (AC-1, AC-4) | whether to save | `createPersistFilter`: key path matches, data is not `null` or `undefined`, ID in `recipeKeepSet(recentIds, favoriteIds)` |
| | recent IDs | `keep-set.ts` snapshot, loaded from `getRecentlyViewedRecipeIds()` |
| | favorite IDs | `keep-set.ts` snapshot, loaded from `offlineFavorites:<userId>` |
| | saved at time | TanStack's `dataUpdatedAt` in the dehydrated query; a detail expires 30 days after it (AC-2) |
| | which locale copy is kept | the copy of that ID with the newest `dataUpdatedAt` (AC-4) |
| Restore (AC-13) | owner stamp | `userId` in the stored `{ client, userId }` |
| | current user | `readStoredUserId()`: the user ID inside the Supabase session entry in AsyncStorage, read with no token refresh |
| Prefetch (AC-5) | due or not | `isPrefetchDue(offlineFavorites.fetchedAt, Date.now())`, 24 hour interval |
| | which IDs | `fetchFavoriteRecipeIds` first 50 |
| | which to fetch | not saved, or saved copy's `dataUpdatedAt` older than 7 days |
| | may start | `useIsRestoring()` false, first NetInfo reading received and online, no run in flight (module level flag) |
| | which locale | `useActiveLocale()` at run time |
| | photo URLs | `RecipeDetail.imageUrl` of each fetched detail |
| Offline signal (AC-6, AC-7) | online or offline | NetInfo `isConnected`, `isInternetReachable` through `onlineManager` |
| Locale fallback (AC-11) | which copy | `pickSavedDetail`: current locale, else `en`, else first saved locale |
| | glossary language | `RecipeDetail.instructionsLocale` of the chosen copy |
| Saved list (AC-12) | entries and order | `savedRecipeList(...)` over the query cache, recent IDs order then favorite IDs order |
| | mocktails filter | `RecipeDetail.mocktailSafe`, `useMocktailsOnly()` |
| Analytics (AC-15) | `source` | `recent` if ID in recent IDs snapshot, else `favorite` |
| | `locale_fallback` | true when the chosen copy's locale differs from the active locale |
| | `platform` | `Platform.OS` |
| Heart offline and after reconnect (AC-9) | favorited or not | `RecipeDetail.isFavorited` of the shown copy, synced into the header's state on change |

**Key invariants**:
- Only a query holding data is saved (mobile's existing rule, kept: an offline refetch flips status to `error` while data is held), and a recipe detail only when its data is not `null`.
- No pruning before the keep set snapshot has loaded, so an early write never wipes saved recipes. With no readable user and no stored stamp, the favorites half can't load, so the snapshot stays unloaded and nothing is pruned. With a stamp, `offlineFavorites` is loaded by the stamped user ID.
- The owner stamp is never overwritten with `null` while the user is unknown.
- `offlineFavorites` IDs are written before their details are fetched, so the filter keeps them.
- The owner filter runs inside `restoreClient`, before `PersistQueryClientProvider` hands data to any screen.
- No mutation reachable from the recipe screen starts while offline.
- The persisted entry's serialized size stays under 1.5 MB (Android's AsyncStorage keeps each entry in one SQLite row, and reading a row over about 2 MB fails, after which the next write replaces the lost cache). The one locale per ID rule bounds it in code. The tracer thread measures it with 70 details plus the glossaries of two locales; if it is over, stop and come back through `/architect`.

**Security model**: no server change and no new RLS. Saved details are treated as the owning user's data (they carry `isFavorited` and `creatorPublicId`) and are removed on a user change (AC-13). No tokens or secrets are added to the cache. AsyncStorage is app private on both platforms; no compliance scope is triggered (no payment, health, or extra PII stored).

**Configuration required**: none. One new dependency, `@react-native-community/netinfo`, installed with `npx expo install` so the version matches the Expo SDK. It needs a new dev client build (EAS), since it is a native module.

**Critical test scenarios**:
- Happy path: open a recipe online, close the app, turn on airplane mode, reopen: Home shows it under Saved for offline, it opens with the banner and no spinner, verifies **AC-1**, **AC-7**, **AC-8**, **AC-12**.
- Failed refetch: a recipe on screen, then the network drops and a refetch fails: the recipe stays, the banner shows, verifies **AC-3**, **AC-6**.
- Pruning: open 25 recipes; only the 20 recent plus favorites stay saved; a cold start with slow storage never wipes them; open a recipe and kill the app at once, and it is still saved, verifies **AC-4**.
- Expiry: a restored detail with `dataUpdatedAt` 31 days ago is dropped while a newer one stays; a `gcTime` of `Infinity` keeps an unwatched restored query after 10 minutes, verifies **AC-2**.
- Guided offline: a saved recipe whose refetch failed still opens Make it mode, verifies **AC-3**.
- Prefetch: a user with 60 favorites, none opened on the phone: after one run, the 50 newest open offline with photos; a failed run writes no `fetchedAt`; a second foreground during a run starts nothing; a favorite that now returns `null` is removed, verifies **AC-5**.
- Restore offline with an expired token: restore finishes at once with no network wait and keeps saved recipes, verifies **AC-13**.
- Not saved: offline, a deep link to a never opened recipe shows Not available offline, verifies **AC-10**.
- Locale: save in Spanish, switch to English, go offline: the Spanish copy opens with the banner, verifies **AC-11**.
- Account switch: user A saves recipes, signs out, user B signs in: no A recipe shows, even with a throttled write pending at sign out; with the switch done while the app is closed, restore drops them; a null `INITIAL_SESSION` clears nothing, verifies **AC-13**.
- Edits: offline, tapping the heart does nothing and a programmatic `mutate` rejects with the offline error, verifies **AC-9**.
- Storage failure: a mocked AsyncStorage write that throws leaves the app working and reports once, verifies **AC-14**.
- Web unchanged: web's existing offline tests pass against the shared module, verifies **AC-17**.

## Build plan

Tracer Bullet: task 1 is the thin thread through every layer (shared rules, persister, network signal, recipe screen, a real device restart), then each task thickens one segment.

1. **Thin thread**: move the pure rules to `packages/shared/src/offlineCache.ts` with web importing them (web tests green); install NetInfo, wire `onlineManager`, set QueryClient `networkMode: "always"`; replace the mobile persister with the owned `offlineQueryCache` persister (30 day `maxAge` plus the per recipe `dataUpdatedAt` filter, `setQueryDefaults` `gcTime: Infinity` per path, one write in flight, old key removed) saving `["recipes","detail"]` for recently viewed IDs; make the recipe screen and `guidedLoad.ts` check data before `error`, set `retry: false` offline and `refetchOnReconnect: true` on the detail query, and render the saved copy offline with the banner. Prove it on the Android emulator: open a recipe, kill the app, airplane mode, reopen by deep link. Measure the serialized entry size. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-6**, **AC-7**, **AC-14**, **AC-17**
2. **Keep set and owner**: `keep-set.ts` snapshot with the no pruning before load rule and the update inside `recordRecentlyViewedRecipe`, one locale per ID, `null` detail exclusion, `readStoredUserId()`, the owner stamp and restore filter (stamp kept while unknown), and clearing on `SIGNED_OUT` and a different non null user (pending write cancelled, memory and disk). Satisfies **AC-4**, **AC-13**, **AC-14**
3. **Offline recipe screen complete**: hide the live sections and rating, make the creator and "based on" links plain text, disable the edit controls with the offline label, sync the heart from props, add the `whenOnline` guard to the favorite, pantry, shopping list, and collection mutations, the Not available offline state (including the redirect and guided deep link cases), and the offline only locale fallback in `use-recipe-detail.ts`. Satisfies **AC-8**, **AC-9**, **AC-10**, **AC-11**
4. **Home saved list**: `useSavedRecipes()` and the Saved for offline section with its empty state, the wait for the keep set, mocktails filter, and the banner on Home. Satisfies **AC-12**, **AC-7**
5. **Favorites prefetch**: `offlineFavorites:<userId>` entry, `use-offline-prefetch.ts` on open and foreground (gated on restore and the first NetInfo reading, one run at a time), `fetchQuery` in batches of 4, the 7 day refresh and `null` removal, glossary and photo prefetch, failure reporting. Satisfies **AC-5**, **AC-14**
6. **Analytics and strings**: `offline_recipe_opened` in the shared analytics catalog and fired from the recipe screen; every new string in all nine locales with the key coverage test. Satisfies **AC-15**, **AC-16**

## Migration plan

**Strategy**: no database migration. One client side storage change, shipped in one app release.
**Phases**:
1. The new build removes `bartenderModeQueryCache` and starts writing `offlineQueryCache`. Quick Build recipes and the glossary saved by the old build are lost once and saved again on the next online open.
**Rollback**: revert the release. The old build ignores `offlineQueryCache` and starts with an empty `bartenderModeQueryCache`, so users lose saved copies once, nothing else.
**Risks**: a user who updates while offline loses their Quick Build saved recipes until they are online again. NetInfo is a native module, so the release needs a new binary (EAS Build), not an over the air update.

## Consequences

**Positive**:
- Recently opened recipes and the 50 newest favorites read offline for 30 days, after a restart, with glossary links (closes the mobile side of feature 110 for recipes, and the spec 0084 glossary note).
- One copy of the offline rules for web and mobile.
- A real online signal in the app that later offline work (feature 155) can reuse.
- Fixes latent bugs: persisted Quick Build entries were subject to the 5 minute default `gcTime`, guided Make it mode broke on a failed refetch, and the heart never picked up a refetched `isFavorited`.

**Negative / tradeoffs**:
- A new native dependency (NetInfo), so this ships in a store build, not an over the air update.
- Quick Build and glossary data also live 30 days instead of 24 hours on disk (they still refetch online).
- Each user's saved recipes vanish on an account switch on a shared phone; the new user starts empty.
- Home's other sections still show their error states offline, under the saved list, because the app wide behavior is kept as is.
- The daily prefetch uses some cellular data (up to 50 small JSON reads, refreshed weekly, plus photos and one glossary) on users who never go offline.
- The web refactor, and the `guidedLoad.ts` change in shared, touch web code. Spec 0086 is still awaiting `/check verify`, so web's tests must stay green.
- Only one language copy of each recipe is kept, so switching language and then going offline shows the older language until the next online open.

**Neutral**:
- `networkMode: "always"` is now an explicit default, where before it was implied by having no `onlineManager` listener.
- Recently viewed order only changes on online opens.

## Follow-up

- [ ] Feature 155 (Mobile offline parity) drops recipe detail from its scope; it keeps favorites, pantry, gear, and profile, and builds on this spec's persister, owner stamp, and `useIsOnline()`.
- [ ] Sentry is not installed on mobile: `reportOfflineError` logs with a `TODO: report to Sentry` until it is.
- [ ] `@react-native-community/netinfo` belongs in `apps/mobile/AGENTS.md` as the offline signal convention (`/sync` owns that).
- [ ] The newly installed `tanstack-query` and `expo-data-fetching` skills are not yet listed in root `AGENTS.md` `## Agent skills`; `/sync` adds them (project wide for TanStack Query, `apps/mobile/AGENTS.md` for the Expo one).
- [ ] The comment in `_layout.tsx` about "no onlineManager" becomes wrong with this change and is rewritten in task 1.
