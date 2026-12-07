# Verify: Offline web app · spec 0086 · updated 2026-12-06
_Steps derived from spec 0086 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Run all of these against a production build with the worker on, never `pnpm web` (dev never registers a worker):
`NEXT_PUBLIC_OFFLINE_ENABLED=true pnpm --filter web build && pnpm --filter web start`.
"Go offline" means DevTools, Network, Offline (or stop the server, which also proves the worker answers).

## UI / manual

### Milestone 3: offline page complete, favorites prefetch, recipe photos
- [ ] Online, open a recipe you have never viewed in this browser, then go offline and open a different unviewed recipe URL → "Not available offline" with a "See everything saved" link plus Favorites and Pantry links, never a spinner → AC-6
- [ ] From that state, click "See everything saved" → the offline page at `/en/offline` with the "You're offline" heading → AC-6, AC-7
- [ ] Online, view two recipes (say Negroni and Mojito), then go offline and open `/en/search` → offline page lists Favorites, Pantry, and a "Recently viewed" list with Negroni and Mojito by name, in most recent first order → AC-7
- [ ] In DevTools, Application, Local Storage, add an extra unsaved UUID to `recentlyViewedRecipeIds`, reload offline → that ID is not listed (only recipes whose data is saved show) → AC-7
- [ ] Clear site data, reload once online with no recipes viewed, go offline, open `/en/search` → only the Favorites and Pantry links, no Recently viewed or Bartender Mode section → AC-7
- [ ] Signed in with Bartender Mode on, open two Quick Build recipes online (`/en/service/build/recipe/<id>`), go offline, open `/en/search` → a "Bartender Mode" section lists both by name → AC-7
- [ ] Turn Bartender Mode off in settings (online), reload, go offline, open `/en/search` → no Bartender Mode section, even though Quick Build data is saved → AC-7
- [ ] Open a saved Quick Build recipe online, close the tab, go offline, open its URL again → the full Quick Build screen (large type, unit toggle working) renders from saved data → AC-8
- [ ] Offline, open `/en/service/build/recipe/<unsaved id>` → "Not available offline", not the Quick Build spinner → AC-6, AC-8
- [ ] Offline, open `/en/service/build/bogus/<id>` → the offline page links view (unknown kind resolves to links) → AC-7
- [ ] Signed in with at least one favorite, clear `offlinePrefetchAt:<userId>` from Local Storage, load any page online, wait about 3 seconds → Network shows the favorites list pages, recipe detail calls for favorites not yet saved, and card photo requests; then `offlinePrefetchAt:<userId>` holds the current time → AC-12
- [ ] Reload right after → no prefetch requests (the 24 hour stamp holds) → AC-12
- [ ] Set the stamp to a time over 24 hours ago, reload → the prefetch runs again → AC-12
- [ ] With 50+ favorites, after the prefetch, go offline, open Favorites → at least the 50 most recent are listed; open a favorite you never viewed → the offline recipe view renders → AC-3, AC-12
- [ ] In mocktails only mode, run the prefetch → only the `mocktailsOnly: true` favorites list key is fetched, for the current locale only → AC-12
- [ ] In Safari (no `requestIdleCallback`), run the prefetch → it starts about 2 seconds after load → AC-12
- [ ] With DevTools emulating Save-Data (or `navigator.connection.saveData` true), reload with no stamp → no prefetch requests → AC-12
- [ ] Block `fetch_favorite_recipes` (DevTools request blocking), reload with no stamp → no console error shown to the user, no stamp written; unblock and reload → it runs → AC-12
- [ ] A user with zero favorites → no list or detail requests beyond the favorite IDs, no stamp written → AC-12
- [ ] Sign out (or switch accounts) → the previous user's `offlinePrefetchAt:<userId>` is removed from Local Storage → AC-16 (data model row)
- [ ] View a recipe online with a bucket photo, go offline, reopen it → the hero photo shows from `cocktailist-images-v1` → AC-5, AC-15
- [ ] Prefetch a favorite you never opened, go offline, open it → the card photo fills the hero slot (hero not cached, card is); with neither cached → `recipe-placeholder.svg` shows, never a broken image → AC-5
- [ ] DevTools, Application, Cache Storage, `cocktailist-images-v1`: entries are keyed by the source photo URL (no `/_next/image`, no `w` or `q`); after viewing a recipe with comment photos, no `comment-photos` entry exists → AC-15
- [ ] Browse enough recipe lists to load more than 100 distinct photos → `cocktailist-images-v1` holds at most 100 entries, the oldest gone first → AC-13
- [ ] Note which hosts answer with CORS: if TheCocktailDB photos never appear in `cocktailist-images-v1`, they are opaque and fall back to the placeholder offline (spec follow-up) → AC-15

### Value sourcing checks
- [ ] Recipe ID comes from the slug: offline, open `/en/recipes/anything-<saved id>` with a wrong slug text → the saved recipe still renders → Value sourcing: recipe ID
- [ ] Locale from the first path segment: view a recipe in `/es/`, go offline, open it under `/es/` → Spanish view; open it under `/en/` with only the Spanish copy saved → "Not available offline" → Value sourcing: locale, recipe fields
- [ ] Recently viewed names come from `recentlyViewedRecipeIds` joined to saved details for the page locale: view a recipe in `/en/` only, then offline open `/es/search` → it is not listed in Spanish → Value sourcing: recently viewed names
- [ ] The Bartender section follows `bartender_mode_enabled` on the saved profile, not the current toggle state elsewhere → Value sourcing: Bartender section
- [ ] The saved Quick Build list comes from persisted `quick-build-recipe` queries: clear IndexedDB `cocktailist-query-cache`, reload offline → the section empties → Value sourcing: saved Quick Build recipes
- [ ] Which favorites: the prefetch covers the newest 50 by `created_at` (favorite one more recipe, rerun with no stamp → it is included, the 51st oldest is not fetched) → Value sourcing: prefetch, which favorites
- [ ] When it last ran: `localStorage` `offlinePrefetchAt:<userId>` per user (two users on one browser keep separate stamps) → Value sourcing: prefetch, when it last ran
- [ ] Mode and locale: switch to `/fr/`, clear the stamp, reload → the prefetch fetches the French list and French details → Value sourcing: prefetch, mode and locale
- [ ] The photo: hero from `cocktailist-images-v1` keyed by source URL, else placeholder → Value sourcing: offline recipe view photo

### Milestone 4: offline banner, disabled controls, kill switch, reporting
- [ ] Online, open any page → no banner, and the empty `role="status"` region sits above the nav → AC-9
- [ ] Go offline (DevTools, Network, Offline) on any page → the banner "You're offline. Showing saved copies." appears at once, without a reload, and a screen reader announces it → AC-9
- [ ] Go back online → the banner disappears on the `online` event → AC-9
- [ ] Open `/es/favorites` and go offline → the banner reads "Sin conexión. Mostrando copias guardadas." → AC-9
- [ ] Throttle the network past 4 seconds (DevTools custom profile, browser still "online"), open `/en/search` → the offline page is served as a fallback and the banner shows, even though `navigator.onLine` is true → AC-2, AC-9
- [ ] From that fallback page, remove throttling and click a link that loads from the network → the banner is gone on the new page (the fallback flag belongs to the page it was raised on) → AC-9
- [ ] Offline, open Favorites → every heart is disabled, and its accessible name (DevTools, Accessibility) is "Unavailable offline" → AC-10
- [ ] Offline, open Pantry → the Add input, each ingredient Add, each Remove, the shelf scan button, the homemade syrup "Add date" and age links, and the syrup warning "Fresh batch" and "Remove" buttons are disabled with the name "Unavailable offline" → AC-10
- [ ] Offline, on Pantry, the My gear tool and glassware checkboxes are disabled, each group is announced with "Unavailable offline", the "Only my gear" switch is disabled and named "Unavailable offline", and so is the gear filter chip under drink ideas → AC-10
- [ ] Offline, open a saved recipe → the ingredient "Add to pantry" and "Add to shopping list" buttons are disabled with the name "Unavailable offline" → AC-10
- [ ] Offline, open a saved Quick Build recipe → the Pin button is disabled with the name "Unavailable offline"; the unit toggle and keep awake still work → AC-10
- [ ] Offline, in the DevTools console, force a write past the disabled button (for example run `document.querySelector('[aria-pressed]').disabled = false` then click the heart) → no request in the Network panel, the heart flips back, nothing is retried when you go online again → AC-10
- [ ] Offline with a pending edit attempt, go online → no favorite, pantry, batch, gear, or pin write is sent (nothing was queued) → AC-10
- [ ] Build with the flag on, visit once so the worker installs, then rebuild and start with the flag unset → on the next visit, DevTools, Application, Service workers shows the stub install and then no worker; Cache Storage has no `cocktailist-` caches → AC-19
- [ ] With the flag off build running, open `/sw.js` → the small stub (install and activate handlers only, no fetch handler) → AC-19
- [ ] Backup path: install the worker from a flag on build, switch the server to a flag off build, block `/sw.js` with DevTools request blocking (so the stub cannot arrive), and reload one page online → the page itself unregisters every worker and deletes the `cocktailist-` caches; any other Cache Storage entry is left alone → AC-19
- [ ] Make worker registration fail (DevTools, Application, Service workers, "Bypass for network" off, then block `/sw.js` with request blocking) and reload twice → exactly one `[offline] sw-register failed` console error in this tab session; open a new tab → one more → AC-18
- [ ] Block IndexedDB (Chrome: site settings, cookies and site data blocked; or Firefox private window) and browse → the app works online, and the console shows exactly one `[offline] persist-write failed` for the session → AC-14, AC-18

### Value sourcing checks (milestone 4)
- [ ] Banner offline state comes from `navigator.onLine` OR the worker's `served-fallback` reply: test each source alone (DevTools Offline only; throttled fallback only) → the banner shows in both → Value sourcing: banner and disabled controls
- [ ] Kill switch on or off comes from `NEXT_PUBLIC_OFFLINE_ENABLED` at build time, read the same way by the worker build and the app: set it only in `apps/web/.env.local` and build → the build log says "offline worker" and the app registers it; remove it and build → "kill switch stub" → Value sourcing: kill switch

## Commands
- [ ] `pnpm --filter web typecheck` → passes (app and `tsconfig.sw.json`) → all
- [ ] `pnpm --filter web exec vitest run src/offline` → `sw-routes`, `offline-link-targets`, `offline-prefetch`, `offline-status`, `offline-guard`, `report-offline-error` suites pass → AC-7, AC-9, AC-10, AC-12, AC-13, AC-15, AC-18, AC-19
- [ ] `NEXT_PUBLIC_OFFLINE_ENABLED=true pnpm --filter web build` → green, `public/sw.js` built → AC-1
- [ ] `pnpm --filter web build-sw` with the flag unset → logs "kill switch stub", and `public/sw.js` has no `fetch` listener and calls `registration.unregister()` → AC-19

## Acceptance-criteria coverage
- AC-5 (photo part) … hero, card fallback, and placeholder steps
- AC-6 … unviewed recipe and unsaved Quick Build steps
- AC-7 … offline page links, unsaved ID, nothing saved, Bartender section steps
- AC-8 … saved Quick Build after a closed tab
- AC-12 … prefetch timing, stamp, Save-Data, mode and locale, silent failure, no favorites steps
- AC-13 … image cache cap step (persister maxAge and keep set were verified in milestone 2)
- AC-15 … image cache key and comment photo exclusion steps
- AC-9 … banner online, offline, online again, Spanish, throttled fallback, and per page reset steps
- AC-10 … disabled controls on Favorites, Pantry, recipe, and Quick Build, plus the forced write and nothing queued steps
- AC-18 … one report per kind per session steps
- AC-19 … stub worker after a flag off deploy, stub contents, and page side backup steps
- AC-1 to AC-4, AC-11, AC-14, AC-16, AC-17, AC-20, AC-21 … earlier milestones, not listed here
