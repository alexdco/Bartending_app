# 0086. Offline web app

**Date**: 2026-12-06
**Status**: In Progress

## Summary

The web app gets a service worker (a small script the browser keeps running between visits that can answer page requests from saved copies), so a returning visitor with no signal can still open their favorites, their pantry, and the recipes they have viewed or favorited. Recipe data is saved in the browser's IndexedDB (a built in local database) through the query cache the app already uses, and one offline page renders those recipes when the network is gone. Everything is read only offline, a slim banner says so, and data stays usable for 30 days. A single environment flag turns the whole thing off and removes the worker from every browser if it misbehaves.

## Requirements

**User stories**:
- As a bartender behind a bar with bad signal, I want my favorites, pantry, and recent recipes to open in the browser, so I can still make the drink.
- As a returning visitor, I want the site to open instead of the browser's error page when I'm offline, so I know what I can still use.
- As the developer, I want one switch that removes the worker everywhere, so a broken worker can't strand users on stale pages.

**Acceptance criteria**:
- **AC-1**: The service worker registers only in a production build and only when `NEXT_PUBLIC_OFFLINE_ENABLED` is `"true"`. `next dev` never registers it. It is served at `/sw.js` with scope `/` and `Cache-Control: no-cache`, so browsers always check for a new version.
- **AC-2**: A returning visitor (one online visit on this browser after the worker installed, within 30 days) who opens any app URL with no network sees an app page, never the browser's offline error. Page loads are network first with a 4 second timeout. On timeout or failure, the worker serves a cached copy if that page is cached (AC-15 allowlist), else the offline page.
- **AC-3**: Offline, `/[locale]/favorites` renders the persisted favorites list (every page loaded or prefetched, covering at least the 50 most recent favorites once AC-12 has run), read only.
- **AC-4**: Offline, `/[locale]/pantry` renders the persisted pantry and gear, read only.
- **AC-5**: Offline, `/[locale]/recipes/[slug]` for a recipe that is saved (viewed on this browser, or among the 50 prefetched favorites) renders the offline recipe view. It shows the photo (if cached, else `recipe-placeholder.svg`), name, glass, ingredients with measures and the working unit toggle, method, instructions, and garnish, reusing the existing detail components. Comments, recommendations, similar recipes, food pairings, journal, versions, and allergens are not shown.
- **AC-6**: Offline, a recipe URL whose data is not saved shows a "Not available offline" state with links to the offline page, never a spinner.
- **AC-7**: Offline, any other page that is not cached shows the offline page. It has a "You're offline" heading and links to Favorites, Pantry, and each recently viewed recipe whose data is saved (by name; IDs with no saved data are left out). When the persisted profile has Bartender Mode on, it also shows a Bartender Mode section listing each saved Quick Build recipe. With nothing saved, it shows only the Favorites and Pantry links.
- **AC-8**: Offline, `/[locale]/service/build/[kind]/[id]` for a recipe saved in Quick Build renders the existing Quick Build screen from persisted data. This closes spec 0023 Quick Build AC-6 on web after a tab is closed.
- **AC-9**: While offline, every page shows a slim banner, "You're offline. Showing saved copies." (Spanish: "Sin conexión. Mostrando copias guardadas."), with `role="status"`. It shows when `navigator.onLine` is false, or when the current page was served as a fallback (AC-2). The fallback flag belongs to the page it was raised on and resets on the next page load that comes from the network. The banner disappears on the `online` event.
- **AC-10**: While offline, edit controls on the offline reachable pages (add or remove pantry items, gear toggles, homemade batch actions, the favorite heart, and the Quick Build pin) render disabled, with the accessible label "Unavailable offline". The mutation hooks behind them also refuse to run while offline (a guard at the start of `mutationFn` that returns the existing offline error), so keyboard and programmatic calls are blocked too. No mutation is started or queued while offline.
- **AC-11**: Opening a recipe page online writes its detail into the persisted query cache under `["recipes","detail",id,locale]`, using the server rendered data with no extra network request.
- **AC-12**: Once per 24 hours per user on a browser, after an online page load, when the browser is idle (`requestIdleCallback`, with a 2 second `setTimeout` fallback where it doesn't exist, such as Safari), a session exists, the user has at least one favorite, and `navigator.connection.saveData` is not true, the app fetches pages of the existing favorites infinite query (current locale and current `mocktailsOnly` value only) until they cover the 50 most recent favorites. It also fetches the detail (and card photo) of each of those 50 that is not already saved. A failure here is silent and retried on the next eligible load.
- **AC-13**: Persisted data expires after 30 days (`maxAge`), and the query client's `gcTime` is also 30 days, so restored data isn't dropped from memory (and then from storage) after the default 5 minutes. Saved recipe details are pruned to a keep set: the `recentlyViewedRecipeIds` (up to 20) plus the first 50 IDs of `["favorites","ids"]`, or recently viewed only when there are no favorite IDs. The image cache holds at most 100 entries, removing the oldest first.
- **AC-14**: The query persister stores data in IndexedDB through `idb-keyval`. On first run it removes the old `localStorage` persisted entry, and the buster changes so no old shape is restored. If IndexedDB is unavailable (blocked, private mode), the app works online with no persistence and reports the failure once per session (AC-18).
- **AC-15**: The worker caches only: same origin `GET` page responses for the allowlist (`/[locale]/offline`, `/[locale]/favorites`, `/[locale]/pantry`), keyed by origin plus path with the query string removed; `/_next/static/*`, `/fonts/*`, `/icons/*`; and images that are not opaque and come from same origin `/_next/image`, TheCocktailDB, or the Supabase `recipe-images` bucket (never `comment-photos` or any other host). Page shells are fetched with `credentials: "omit"`, and a response is stored only if it is a 200 that wasn't redirected. The worker never caches Supabase or other API calls, RSC requests (detected by the `RSC: 1` header or an `_rsc` query parameter), non `GET` requests, or any other page (admin, account, auth, service, search, and so on).
- **AC-16**: The persisted cache carries the `userId` that owned it. On restore, if that ID differs from the current session's user (or no session can be read), the `favorites`, `pantry`, `gear`, `profile`, `bar-service-data`, and `quick-build-recipe` entries are dropped before any component reads them. The same entries are removed on the `SIGNED_OUT` event and whenever the signed in user changes, from both the in memory cache and IndexedDB, matched by the same key path matcher used for saving. This also covers a user change that happened while the tab was closed, and another tab writing an old copy. Public recipe details and the worker caches (which hold no user data) are kept.
- **AC-17**: A new worker version activates at once (`skipWaiting` plus `clients.claim`). On activate it deletes only page caches from other versions. The static cache is not versioned: its entries are content hashed, so a tab still running the old build keeps finding its chunks. Open tabs keep working with no reload prompt.
- **AC-18**: Worker registration failures and persister write failures (quota exceeded, IndexedDB blocked) go through one reporting function tagged `offline`, at most once per session for each kind.
- **AC-19**: With `NEXT_PUBLIC_OFFLINE_ENABLED` not `"true"`, the build emits a stub `/sw.js` that, on install and activate, deletes every cache whose name starts with `cocktailist-`, unregisters itself, and handles no fetches. This reaches browsers even if the app page itself can't load. As a backup, the next online page load also unregisters any service worker on the origin and deletes those caches.
- **AC-20**: Offline with a stored session, the guest session bootstrap does not block the page. Session gated queries (`enabled: session !== null`) restore and render persisted data, and `ensureAnonymousSession` failing offline shows nothing worse than a console error. Offline screens render whenever `data !== undefined`, including when the query is paused, never a spinner on `isPending` alone.
- **AC-21**: The offline page is `noindex`, is left out of `sitemap.ts`, and online responses pass through the worker unchanged.

## Decision

**Chosen option**: Option 1: Saved data with one offline page, behind a hand written service worker.

Recipe, favorites, pantry, and profile data live in the TanStack Query persister (moved to IndexedDB). A hand written service worker (no build plugin) keeps the app shell and a few page shells. When the network fails, the worker serves one offline page, and that page decides from the URL whether to render a recipe, Quick Build, or a list of links.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (browser only; no Postgres change):

| Store | Key | Holds | Written when | Limit / expiry | Cleared on sign out or user change |
|---|---|---|---|---|---|
| Query persister, IndexedDB via `idb-keyval`, one entry `cocktailist-query-cache`, stamped with the owning `userId` (AC-16) | `["recipes","detail",id,locale]` | public recipe detail (`fetchRecipeDetail` shape) | seeded on recipe page view (AC-11); fetched for favorites (AC-12) | 30 days; pruned to recently viewed plus 50 favorites | no |
| | `["favorites","ids"]`, `["favorites","list",locale,{mocktailsOnly}]` | the user's favorites | normal fetch, plus prefetch | 30 days | yes |
| | `["pantry",locale,{mocktailsOnly}]`, `["gear"]` | the user's pantry and gear | normal fetch | 30 days | yes |
| | `["profile"]` | profile, including the Bartender Mode flag | normal fetch | 30 days | yes |
| | `bar-service-data`, `quick-build-recipe` prefixes | Bartender Mode (unchanged keys, moved from `localStorage`) | as today | 30 days | yes (as today) |
| Cache Storage `cocktailist-pages-vN` | origin plus path, query removed | HTML shells: offline, favorites, pantry, per locale | warmed at install and on locale change (`credentials: "omit"`, 200 and not redirected only); refreshed in the background (`event.waitUntil`) whenever a live response arrives, even after the 4 s fallback | replaced per worker version | no |
| Cache Storage `cocktailist-static` (not versioned) | request URL | `/_next/static/*`, `/fonts/*`, `/icons/*` | cache first on fetch, plus every `/_next/static/` URL found in a warmed shell's HTML | entries not used for 30 days are swept on activate (last use tracked in a small `cocktailist-static-meta` IndexedDB map) | no |
| Cache Storage `cocktailist-images-v1` | the image source URL (the `url` param for `/_next/image`, ignoring `w` and `q`) | recipe photos from the allowlisted hosts (AC-15), non opaque only | on fetch; favorite card photos during prefetch | 100 entries, oldest out | no |
| `localStorage` `recentlyViewedRecipeIds` | | up to 20 IDs | unchanged | unchanged | unchanged |
| `localStorage` `offlinePrefetchAt:<userId>` | | ISO timestamp of the user's last AC-12 run | after a prefetch run | none | yes |

The persister's `shouldDehydrateQuery` uses a pure allowlist matcher on key paths (`["recipes","detail"]`, `["favorites","ids"]`, `["favorites","list"]`, `["pantry"]`, `["gear"]`, `["profile"]`, `["bar-service-data"]`, `["quick-build-recipe"]`), not on `queryKey[0]` alone, so recipe search and other `recipes` keys are never persisted. Only `status === "success"` queries are written. Pruning (AC-13) can't happen inside `shouldDehydrateQuery`, because it only sees one query. Instead, a module level `getRecipeKeepSet()` reads `recentlyViewedRecipeIds` and `queryClient.getQueryData(["favorites","ids"])`, and the matcher rejects any `["recipes","detail",id,…]` whose `id` isn't in that set. The same matcher drives the sign out clearing (AC-16).

**State transitions** (service worker):
`installing` (warm the shells for the registering locale and their static assets) → `activated` (`skipWaiting`, `clients.claim`, delete `cocktailist-pages-*` caches from other versions, sweep unused static entries) → `controlling` → `redundant` (replaced by a new version, or by the flag off stub, AC-19). A warm failure does not fail install. The shells are fetched again on the next online visit.

**Offline page rendering** (the seam task 1 proves): the `/[locale]/offline` page renders a neutral skeleton on the server and on the first client render. It reads `window.location.pathname` only after mount (`useSyncExternalStore` with a `null` server snapshot), then calls `resolveOfflineView`. Every link on it is a plain `<a href>` (a full page load), never the next-intl `Link`, so the Next router never tries to reconcile the offline route with the URL in the address bar. If task 1 shows Next still redirects or errors when the shell is served at another URL, stop and come back through `/architect`. The fallback then is a static, non Next `offline.html` that reads IndexedDB directly, which would change AC-5's "reuse the existing detail components".

**Interface surface** (no new HTTP API; the surfaces are the worker's routes and client modules):

| Surface | Kind | Key inputs | Key outputs | Auth | Key errors / fallbacks |
|---|---|---|---|---|---|
| `/sw.js` | static file, built from `apps/web/src/offline/sw.ts` by esbuild in `prebuild` | none | the worker | public | missing in dev (by design) |
| Worker `fetch`: navigation | network first, 4 s timeout | request URL, `mode: navigate` | live response; else cached allowlisted shell for that URL; else `/[locale]/offline` shell (locale from path, else `DEFAULT_LOCALE`) | n/a | posts `{ type: "served-fallback" }` to the client when it falls back |
| Worker `fetch`: `/_next/static`, `/fonts`, `/icons` | cache first | request | cached or network response | n/a | network error passes through |
| Worker `fetch`: images | cache first by source URL, network fill | request (`destination: image`) | cached or network response | n/a | opaque responses are passed through but not stored |
| Worker `fetch`: RSC (`RSC: 1` header or `_rsc` param) | network only | request | live response; offline (`navigator.onLine` false in the worker) an immediate `Response.error()` | n/a | Next's failed RSC fetch then falls back to a full navigation, which the navigation route handles. Task 1 verifies this against Next 16 on a throttled network. |
| Worker `fetch`: everything else (Supabase, API, non `GET`) | not handled | | browser default | | |
| Worker `message` `{ type: "warm", locale }` | client to worker | locale | caches the three shells for that locale plus their `/_next/static/` assets | n/a | ignored offline |
| `/[locale]/offline` | Next page, client component | `window.location.pathname` | the view chosen by `resolveOfflineView` | public, `noindex` | the not available state (AC-6) |
| `resolveOfflineView(pathname)` | pure function, `apps/web/src/offline/` | pathname | `{ view: "recipe", id, locale }`, `{ view: "quickBuild", kind, id, locale }`, or `{ view: "links", locale }` | | unknown paths resolve to `links` |
| `OfflineRegistration` | client component in `Providers`, shipped in every build | `NEXT_PUBLIC_OFFLINE_ENABLED`, `process.env.NODE_ENV` | registers the worker and posts `warm`, or unregisters it and deletes caches (AC-19 backup) | | registration failure goes to `reportOfflineError` |
| `useIsOffline()` | hook | `online`/`offline` events, `served-fallback` message | boolean for the banner and disabled controls | | |
| `SeedRecipeDetail` | client component on the recipe page | the recipe the server already fetched, `id`, `locale` | `queryClient.setQueryData(recipeDetailQueryKey(id, locale), recipe)` | | |
| `useOfflinePrefetch()` | hook in `Providers` | session, favorites, `offlinePrefetchAt:<userId>`, `saveData`, `mocktailsOnly`, locale | the favorites pages and details in the cache, card photos in the image cache | session required | silent failure (AC-12) |
| `reportOfflineError(kind, error)` | function | `"sw-register"` or `"persist-write"` | one report per kind per session | | `console.error` today; Sentry once feature 20 lands |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Offline recipe view | recipe ID | `extractIdFromRecipeSlug` on the `[slug]` segment of `location.pathname` (already in `@bartendingapp/shared`) |
| Offline recipe view | locale | first path segment (every page path is locale prefixed, `proxy.ts`), validated with `isSupportedLocale`, else `DEFAULT_LOCALE` |
| Offline recipe view | recipe fields (name, glass, measures, method, instructions, garnish, photo URL) | persisted `["recipes","detail",id,locale]` |
| Offline recipe view | the unit toggle default | the same source `RecipeMeasures` uses today (unchanged) |
| Offline recipe view | the photo | `cocktailist-images-v1`, keyed by the source URL, so a card photo saved by prefetch also serves the hero slot; else `recipe-placeholder.svg` |
| Persister restore | the owning user | the `userId` stamped on the persisted entry, compared with the user ID of the stored Supabase session (`getSession()`, which reads local storage and works offline) |
| Offline page links | recently viewed names | `recentlyViewedRecipeIds` from `localStorage`, joined to the persisted recipe details for the locale |
| Offline page Bartender section | whether to show it | `bartender_mode_enabled` on the persisted `["profile"]` |
| Offline page Bartender section | the saved Quick Build recipes | the persisted `quick-build-recipe` queries in the cache |
| Favorites and Pantry offline | list contents | the persisted favorites and pantry or gear queries; the `mocktailsOnly` part of the key comes from `useMocktailsQuery`, as today |
| Banner and disabled controls | offline state | `navigator.onLine` plus `online`/`offline` events, OR'ed with the worker's `served-fallback` message |
| Navigation fallback | the timeout | the constant `NAVIGATION_TIMEOUT_MS = 4000` in `sw.ts` |
| Worker cache names | the version `vN` | a build ID injected by esbuild `define` at `prebuild` (`VERCEL_GIT_COMMIT_SHA`, else a timestamp) |
| Prefetch | which favorites | `fetchFavoriteRecipeIds` order (most recent first), first 50 |
| Prefetch | when it last ran | `localStorage` `offlinePrefetchAt:<userId>` |
| Prefetch | which mode and locale | the current `useMocktailsQuery().mocktailsOnly` and `useLocale()` |
| Persister | expiry | `maxAge: 30 * 24 * 60 * 60 * 1000`, with the `QueryClient` default `gcTime` set to the same value |
| Persister | buster | `"offline-v1"` (replaces `bartender-mode-v2` on web) |
| Pruning | which recipe details to keep | the union of `recentlyViewedRecipeIds` and the first 50 favorite IDs, applied in `shouldDehydrateQuery` |
| Kill switch | on or off | `NEXT_PUBLIC_OFFLINE_ENABLED` at build time |

**Key invariants**:
- The worker never stores a response that carries user data. Every user specific value lives only in the persister, which AC-16 clears.
- The worker never changes an online response (network first passes the live response through).
- The worker never handles a non `GET` request, a cross origin request other than images, or an RSC request.
- Offline, no mutation runs or queues (AC-10). Existing mutation hooks are not changed to persist.
- At most one worker version's `pages` cache exists after activate. The static cache is shared across versions and swept by last use.
- Images from user generated buckets (`comment-photos`) and unlisted hosts are never stored.
- Cached page shells come from cookieless, non redirected 200 responses only.
- `/sw.js` is never cached by the HTTP cache (`Cache-Control: no-cache` via `next.config.ts` `headers()`).

**Security model**:
- Public data (recipe details, page shells, static assets, photos) may live in shared browser storage indefinitely within the caps above.
- User data (favorites, pantry, gear, profile, bar data) lives only in the IndexedDB persister and is removed on sign out or user change (AC-16), which extends spec 0023's shared terminal rule to the new keys.
- The worker's scope is `/`, and the allowlist (AC-15) keeps admin, account, auth, and service HTML out of every cache.
- No new secrets. No regulated data is in scope.

**Configuration required**:
- `NEXT_PUBLIC_OFFLINE_ENABLED`: `"true"` turns the worker on. Unset or anything else turns it off and triggers the unregister path (AC-19). Set it in Vercel Production (and Preview if you want to test there) when you're ready to ship. Unset is the safe default.
- New dev dependency `esbuild` in `apps/web` (pnpm's strict layout means the copy inside `tsx` can't be imported). New dependency `idb-keyval`.
- `apps/web/.gitignore` adds `/public/sw.js` (a build output).

**Critical test scenarios**:
- Happy path: view a recipe online, close the tab, go offline, open the recipe URL: the offline recipe view renders with the photo and the banner, verifies **AC-2**, **AC-5**, **AC-9**, **AC-11**.
- Happy path: online visit, then offline cold open of Favorites and Pantry: lists render, the heart and pantry controls are disabled, verifies **AC-3**, **AC-4**, **AC-10**.
- Failure case: offline, open an unviewed recipe, then `/en/search`: "Not available offline", then the offline page with links, verifies **AC-6**, **AC-7**.
- Failure case: slow network (devtools throttled past 4 s): the cached shell or offline view shows within about 4 s, and the banner appears, verifies **AC-2**, **AC-9**.
- Failure case: IndexedDB blocked: the app loads online with no persistence and one report, verifies **AC-14**, **AC-18**.
- Auth/permission: sign out, go offline, open Favorites: no previous user's favorites appear; a previously viewed recipe still renders, verifies **AC-16**.
- Auth/permission: with the tab closed, sign in as a different user in another tab, then close it, go offline, and reopen: the first user's favorites and pantry are not restored, verifies **AC-16**.
- Privacy: the cached Favorites and Pantry shells, fetched cookieless, contain no user ID, name, or pantry data; a comment photo is never in `cocktailist-images-v1`, verifies **AC-15**.
- Lifecycle: deploy a new build with a tab open: the new worker controls the tab, old page caches are gone, and the old tab can still load a lazy chunk it hadn't loaded yet, verifies **AC-17**.
- Restore lifetime: restore offline, wait past 5 minutes, reload offline: the data is still there, verifies **AC-13**.
- Kill switch: build with the flag off over a browser that has the worker: the stub worker installs, no registration and no `cocktailist-` caches remain, even before the page's own code runs, verifies **AC-19**.
- Unit (vitest): `resolveOfflineView`, the persist key matcher plus keep set pruning, the restore owner check, the request classifier (`classifyRequest`: navigation, RSC, static, allowlisted image, other), the page cache key and image cache key normalizers, and the `/_next/static/` URL extractor for warmed shells, verifies **AC-5**, **AC-7**, **AC-13**, **AC-15**, **AC-16**.

## Build plan

Tracer Bullet: the first task proves the riskiest seam end to end (a worker serving a Next page shell at a different URL, hydrating, and rendering from persisted data). Later tasks thicken it. No migration.

1. **Tracer thread**: `apps/web/src/offline/sw.ts` with the navigation route (network first, 4 s, fallback to `/[locale]/offline`), cache first for static assets, version named caches, and `skipWaiting`/`clients.claim`; an esbuild bundling script run from `prebuild`, writing `public/sw.js` (gitignored); the `Cache-Control: no-cache` header for `/sw.js` in `next.config.ts`; `OfflineRegistration` gated on the env flag and production; the RSC route (fails fast offline); the `/[locale]/offline` page with mount only rendering, plain `<a href>` links, `resolveOfflineView`, and the recipe view; `SeedRecipeDetail` on the recipe page; `["recipes","detail"]` added to the existing persister allowlist; `gcTime` set to 30 days. Prove three things: view a recipe, close the tab, go offline, reopen it, and it renders with no hydration error or redirect; an offline click on a recipe link reaches the same view quickly; and a lazy chunk still loads in an old tab after a redeploy. If the first proof fails, stop and come back through `/architect` (see *Offline page rendering*). Before writing the worker, read the PWA guide in `node_modules/next/dist/docs/` (per `apps/web/AGENTS.md`). Satisfies **AC-1**, **AC-2**, **AC-5**, **AC-11**, **AC-17**, **AC-21**.
2. **Persister to IndexedDB**: swap `webLocalStoragePersisterAdapter` for an `idb-keyval` adapter, buster `offline-v1`, `maxAge` 30 days, the one time `localStorage` cleanup, the key path allowlist matcher with pruning, and IndexedDB failure handling through `reportOfflineError`. Satisfies **AC-13**, **AC-14**, **AC-18**.
3. **Favorites and Pantry**: persist the favorites, pantry, gear, and profile keys; the worker caches the allowlisted shells (cookieless, 200 and not redirected only) and warms them on `install` and on the `warm` message, including their `/_next/static/` assets; stamp the persisted cache with `userId` and drop user keys on restore when it doesn't match; clear the user keys on `SIGNED_OUT` and on user change, in memory and in IndexedDB, with the shared key path matcher; confirm session gated queries render persisted data offline without waiting on the bootstrap. Satisfies **AC-3**, **AC-4**, **AC-15**, **AC-16**, **AC-20**.
4. **Offline page complete**: the not available state, recently viewed links, the Bartender Mode section, and the Quick Build view reusing the Quick Build page client. Satisfies **AC-6**, **AC-7**, **AC-8**.
5. **Favorites prefetch and photos**: `useOfflinePrefetch` (idle with the Safari fallback, 24 h per user, skip with no favorites, `saveData`, current mode and locale, 50 favorites, card photos) and the worker's image route (host allowlist, source URL key, non opaque only, cap 100). Satisfies **AC-12**, **AC-13**.
6. **Offline UX**: `useIsOffline` (including the per page fallback flag), the banner in the locale layout (strings in `en.json` and `es.json`), and the disabled state plus "Unavailable offline" label on the listed controls, with the matching offline guard in each mutation hook. Satisfies **AC-9**, **AC-10**.
7. **Kill switch and reporting**: the flag off stub `sw.js` emitted by the bundling script, the client side unregister backup, and `reportOfflineError` once per kind per session. Satisfies **AC-18**, **AC-19**.
8. **Tests**: vitest beside the source for the pure functions listed in Critical test scenarios. Satisfies **AC-5**, **AC-7**, **AC-13**, **AC-15**.

## Consequences

**Positive**:
- The web app opens offline for returning visitors, and Quick Build's web offline promise (spec 0023) finally holds after a tab is closed.
- No build plugin, so Turbopack upgrades can't break the worker; its logic is pure functions tested with vitest.
- One storage layer for all offline data, already cleared correctly for shared terminals.

**Negative / tradeoffs**:
- A second recipe render path (the offline view) exists beside the server rendered page. A field added to the detail page shows offline only if it's added to the offline view too.
- Serving the offline shell at another URL relies on Next hydrating a page at a URL it wasn't rendered for. Mount only rendering and plain links shrink the risk, and task 1 proves it first. If a Next upgrade breaks it, offline breaks until it's fixed, and the static `offline.html` fallback costs the shared detail components.
- The static cache grows across deploys until its 30 day sweep, which is the price of never stranding an open tab.
- A first time visitor, or one whose browser evicted storage, gets nothing offline. Safari wipes storage after 7 days without a visit unless the site is installed to the home screen, so 30 days is best effort there.
- Favorites prefetch costs up to 50 detail RPCs and photos per browser per day for active users with favorites.
- Moving the persister to IndexedDB drops every visitor's saved Bartender Mode cache once (new buster), so Quick Build recipes must be opened again online after deploy.
- Errors only reach the console until Sentry exists on web (feature 20).

**Neutral**:
- Spec 0023's Quick Build web persister details (the `localStorage` adapter, the 24 hour `maxAge`, the buster) are superseded on web by this spec. Mobile is unchanged.
- `public/sw.js` becomes a build output; `pnpm web` dev never has a worker, so offline behavior is tested against `next build && next start`.

## Follow-up

- [ ] Mobile parity: persist the same favorites, pantry, gear, profile, and recipe detail keys in mobile's AsyncStorage persister (no service worker needed). This is a small, separate scope item.
- [ ] When feature 20 (Sentry) lands on web, point `reportOfflineError` at Sentry with the `offline` tag.
- [ ] `/sync`: spec 0023 Quick Build's web persister rows (`localStorage` adapter, 24 h `maxAge`, buster) are stale once task 2 ships.
- [ ] Set `NEXT_PUBLIC_OFFLINE_ENABLED=true` in Vercel when you're ready to ship. This is a manual step.
- [ ] Find out which image hosts (TheCocktailDB, the Supabase `recipe-images` bucket) answer with CORS headers. Images from hosts that don't stay uncached offline (opaque) and show the placeholder.
