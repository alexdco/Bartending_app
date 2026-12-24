# 0086. Offline web app: rationale

## Context

Scope feature 110 asks for the web app to work behind a bar with bad signal: favorites, pantry, and recently viewed recipes should open for a returning visitor with the network off. The web app has a manifest (spec 0037) but no service worker, so a tab closed and reopened offline shows the browser's error page. The app's own JavaScript never runs. That gap also means spec 0023 Quick Build AC-6 on web (a closed tab still renders a saved recipe) can't actually hold today, even though the `localStorage` persister it describes exists.

Forces that shaped the choice:
- **Rendering split.** Recipe detail is server rendered for SEO. Favorites, pantry, and home are thin server pages around client components that fetch with TanStack Query. Next's App Router navigates between pages by fetching RSC payloads (the server's component data stream), not HTML. So a browser cache of HTML pages only sees full page loads, not the clicks people actually make.
- **Existing persistence.** `providers.tsx` already persists two Bartender Mode key prefixes to `localStorage` with a 24 hour `maxAge`, and clears them on sign out or user change (the shared back bar terminal rule from spec 0023). `localStorage` has a hard limit of about 5 MB and blocks the main thread on every write.
- **Build tooling.** `next build` runs Turbopack (the Next 16 default). Service worker tooling for Next has historically hooked the webpack build.
- **No server work wanted.** The catalog and favorites are already readable through Supabase RPCs from the browser. A design that needs new endpoints or extra Vercel renders adds cost for an offline nicety.
- **Mobile.** Mobile persists only Bartender Mode and the glossary, not favorites or pantry. So "matching mobile" in the scope row is a direction, not an existing contract. The engineer chose to keep this spec web only.

## Options considered

### Option 1: Saved data with one offline page (chosen)

Put recipe, favorites, pantry, and profile data in the TanStack Query persister. Seed recipe detail from the server rendered page and prefetch favorites through Supabase. A service worker keeps static assets and a few client page shells. Any failed navigation gets one offline page, which renders a recipe, Quick Build, or a list of links from persisted data.

**Pros**:
- Works for client side navigations as well as full page loads, because it doesn't depend on which HTML the browser happened to fetch.
- Favorites prefetch is a Supabase RPC per recipe, not a server render.
- One storage layer, which already has shared terminal clearing.

**Cons**:
- A second, smaller recipe render path to keep in step with the detail page.
- It relies on Next hydrating the offline shell at a URL it wasn't rendered for.

### Option 2: Cache real pages (HTML)

The worker stores the server rendered HTML of every recipe page visited, and fetches each favorite's page to cache it.

**Pros**:
- Full fidelity offline. The exact page, with no second render path.

**Cons**:
- Client side navigations produce no HTML, so each view needs an extra page fetch just to cache it.
- Prefetching 50 favorites means 50 server renders per browser per day, which is real Vercel cost.
- Cached HTML can carry user specific markup if a page ever starts rendering per user on the server. That's a quiet privacy trap.

### Option 3: Serwist instead of a hand written worker

The same data first design, using Serwist (the maintained successor to next-pwa) for routing, strategies, and a precache manifest.

**Pros**:
- Battle tested caching strategies and expiration plugins.

**Cons**:
- Its main integration hooks the webpack build; Turbopack support is newer (as of this writing, worth checking before you revisit).
- A generated precache manifest is unnecessary when caching happens at runtime only, and it's one more build step to debug.

### Option 4: Data persistence only, no service worker

Extend the persister to the new keys and stop there.

**Pros**:
- Smallest change, no worker lifecycle to manage.

**Cons**:
- Does not meet the requirement. A cold offline open never reaches the app, so the persisted data is unreachable.

## Rationale

Option 1 fits how this app actually renders. Recipe pages are server rendered, but people reach them by client side navigation, so the reliable thing to save is the data, not the HTML. The persister already exists and already obeys the shared terminal rule, so extending it costs less than building a second store with its own clearing. Seeding from the server render and prefetching through RPCs keeps the "no server work" force intact, where Option 2 would turn every favorite into a Vercel render.

The worker is hand written rather than Serwist because, with runtime caching only, the worker is about 150 lines of routing that's easy to test as pure functions, and it can't be broken by the Turbopack build path. The engineer picked IndexedDB over `localStorage` because 30 days of favorites, pantry, and about 70 recipes risks the 5 MB limit, and a full quota quietly stops all persistence. Quiet activation is safe because static chunks are content hashed and the static cache isn't versioned. A tab running the previous build still finds its chunks, and only page shells are replaced per version.

Read only offline (no queued edits) avoids settling conflicts for a feature whose job is reading a recipe. The env flag kill switch exists because a broken fetch handler is the one failure mode that can strand users on stale pages until they clear site data. It works mainly through a self removing stub `sw.js`, because browsers check `/sw.js` for updates on navigation even when the page itself is broken, while a client side unregister needs the app to load.

## Settled during writing (runner up in brackets)

- Quick Build links on the offline page list the Quick Build recipes saved on this browser, rendered with the existing Quick Build page client [link only to the Service screen, which needs non persisted bar queries].
- `["profile"]` is persisted, so the offline page knows whether Bartender Mode is on, and it's cleared on sign out [a separate `localStorage` flag, a second source of truth].
- Persist matching uses key paths, not `queryKey[0]`, so `["recipes", …]` search keys never persist [an explicit list of whole keys, which breaks when a key gains a parameter].
- The image cache is keyed by the source URL, ignoring the `/_next/image` width and quality, so any cached size serves offline [key by full URL, which misses whenever the viewport picks a different width].
- Opaque cross origin images are not stored. Chrome pads each opaque entry by several MB of quota, so 100 of them would eat the storage budget [store them and accept the padding].
- `/_next/static/` assets referenced by each warmed shell are cached at warm time, so a shell visited only by warming still hydrates [rely on runtime caching only, which leaves a never visited Pantry page broken offline].
- The persisted cache is stamped with its owner's `userId` and checked on restore, because the existing clearing effect only notices a user change while the tab is open [a `BroadcastChannel` sign out message, which still misses a closed tab].

## Cross check (2026-12-06)

A read only review on another model raised the stale chunk deletion, the kill switch needing a loadable page, restore before clearing, `gcTime` below `maxAge`, cookie bearing shell warming, user photos in the image cache, the pruning source, RSC detection, and prefetch and banner details. All were applied as the rules above. Two points were declined. A static, non Next offline page as the primary path: the engineer chose to reuse the detail components, and it remains the documented fallback if task 1 fails. Migrating the old `localStorage` Bartender Mode cache: one re-fetch after deploy is cheaper than migration code.

## Settled during writing, continued

- Errors go through `reportOfflineError` (console today), because Sentry isn't installed on web yet (scope feature 20) [install Sentry here, which would pull a separate feature into this one].
