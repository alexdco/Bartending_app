# 0114. Offline recipe reading on mobile: rationale

## Context

> ⚠️ Premise note: feature 155 (Mobile offline parity) also lists recipe detail, next to favorites, pantry, gear, and profile. If both features build recipe persistence, the mobile persister ends up with two owners and two keep rules. This spec takes recipe reading, plus the shared groundwork (lifetime, memory lifetime, owner stamp, online signal). Feature 155 keeps only the account data and builds on top of it.

Bartenders use the mobile app behind bars with bad or no signal. Today the app keeps a saved query cache on the phone (TanStack Query's AsyncStorage persister, from spec 0023), but it only saves Bartender Mode data, the glossary, and the theme preference, for 24 hours. A recipe opened a minute ago is gone after the app restarts offline. Worse, the recipe screen checks `error` before its data, so a recipe already on screen is replaced by "We couldn't load this recipe" as soon as a refetch fails. The query client also uses TanStack's default memory lifetime (`gcTime`, 5 minutes), so even the entries that are saved can be dropped from memory, and then from storage, after a few unused minutes.

The recipe detail payload (`fetch_recipe_detail`) is mostly catalog data, but it also carries per user values: `isFavorited`, which drives the heart, and `creatorPublicId`. The app has no online or offline signal today: nothing wires a network listener into TanStack's `onlineManager`, so every query and mutation runs and fails offline, and every screen relies on that behavior for its error state. Mobile storage is AsyncStorage, which keeps each entry in one SQLite row on Android, so one very large entry can fail to write.

The web app solved the same problem in spec 0086 (a 30 day lifetime, a keep set of 20 recently viewed plus 50 prefetched favorites, an owner stamp, disabled edits, a banner). Its pure rules live in `apps/web/src/offline/`, not in `packages/shared`, although AGENTS.md says non UI logic shared by both apps belongs there. Mobile doesn't have Sentry yet; errors are logged with a `TODO: report to Sentry`.

Without a decision, feature 159 stays unbuilt, the glossary's offline promise from spec 0084 stays hollow on mobile (terms can link offline, but the recipe they link from can't open), and feature 155 has no foundation to build on.

## Options considered

### Option 1: Extend the existing mobile query persister

Add `["recipes","detail"]` to the persister already mounted in `_layout.tsx`. Raise the lifetime to 30 days, set `gcTime` per persisted key, add a keep set, an owner stamp, a daily favorites prefetch, and a NetInfo signal wired into `onlineManager`. Reuse web's pure rules by moving them into `packages/shared`.

**Pros**:
- Reuses the cache the recipe screen already reads: no second data path, so the saved copy is exactly what the screen renders online.
- Matches web's model, so one shared set of rules and one mental model.
- Small surface: no new storage engine, no schema change.

**Cons**:
- The whole persisted cache is one AsyncStorage entry, so size has to be watched (the 1.5 MB invariant).
- Owner filtering and pruning have to work within TanStack's persister hooks (`shouldDehydrateQuery` sees one query at a time), which needs a module level keep set snapshot.
- Adds a native dependency (NetInfo), so the release needs a store build.

### Option 2: A separate offline recipe store

Write each opened recipe into its own AsyncStorage key (or an MMKV store) outside the query cache, and read it back on the recipe screen when the fetch fails.

**Pros**:
- One entry per recipe, so no single large row, and pruning is a plain key delete.
- Independent of TanStack's persister internals.

**Cons**:
- A second data path: the screen must merge two sources, and the saved shape can drift from the live `RecipeDetail` shape.
- Duplicates the keep set, owner, and expiry logic that web already has against the query cache.
- MMKV would be another native dependency with no other use in the app.

### Option 3: A full local catalog with expo-sqlite

Sync the whole recipe catalog (and translations) into an on device SQLite database, so every recipe reads offline, searched locally.

**Pros**:
- Every recipe, not only opened ones, plus offline search.
- No size pressure on a single row.

**Cons**:
- A sync engine to build and run: versioning, deltas, nine locales, images.
- Much larger download and storage for users who may never go offline.
- Far beyond what the scope row asks ("recently opened recipes").

### Option 4: Fix in place, minimum

Only fix the screen's data before error order and add `["recipes","detail"]` to the existing 24 hour persister, with no keep set, prefetch, owner stamp, or online signal.

**Pros**:
- A few lines, shippable over the air.

**Cons**:
- 24 hours is too short for "the bar I work at on weekends", and the 5 minute `gcTime` still drops entries.
- Storage grows with every recipe opened.
- Another account's heart state can show; edits fail with confusing errors; there's no way to find saved recipes offline.

## Rationale

Option 1 wins because the problem is about keeping what the app already fetched, and the app already has the machinery to keep fetched queries. Extending it means the saved copy is the same object the screen renders online, so there is no merge logic and no shape drift (Option 2's main risk). It also lets mobile share web's tested rules instead of rewriting them, and moving them into `packages/shared` fixes an existing breach of the project's rule on shared logic.

Option 3 solves a bigger problem than the one asked: full offline search is a product decision with real cost (a sync engine and a much larger footprint). Option 4 is tempting for its size, but it fails the scope's done line (a lifetime the spec sets, reached after a restart) in practice because of the 5 minute memory lifetime. It also leaves the account safety gap open.

The single entry size risk in Option 1 is bounded by the keep set (at most 70 details) and checked in the tracer thread against a hard invariant, with a route back to `/architect` if it fails. The NetInfo choice is deliberately kept narrow: `networkMode: "always"` keeps every other screen's behavior exactly as it is today, so the online signal adds information without changing how the rest of the app fails. Saved details are cleared on an account change because the heart state comes straight from the detail payload. On mobile, the "no readable user" case keeps the details (unlike web), because an expired session offline is the normal case behind a bar, and dropping the recipes then would defeat the feature.

## Tool discovery

The engineer asked for an Agent Skill and MCP search for the new tool (NetInfo). No dedicated NetInfo skill or MCP server was found. The engineer installed two nearby skills into `.claude/skills/`: `expo/skills@expo-data-fetching` (the current name of the skill listed as `native-data-fetching`; it covers React Query, caching, retries, and offline support in Expo) and `tanstack-skills/tanstack-skills@tanstack-query` (general TanStack Query conventions, with no persister or `onlineManager` coverage in its listing). Not installed: `deckardger/tanstack-agent-skills@tanstack-query-best-practices`.

## Cross check

A read only pass on a different model (Sonnet) found 17 gaps in the first draft. The engineer chose to apply all the recommended fixes. The load bearing ones: a 30 day `gcTime` overflows the timer (now `Infinity`); `maxAge` is per snapshot, not per recipe (a per recipe `dataUpdatedAt` filter was added); awaiting `getSession()` offline can stall restore (the user ID is now read from the stored session); `networkMode: "always"` disables `refetchOnReconnect` and keeps retries (both set on the detail query); and `guidedLoad.ts` and the heart state had the same stale data bugs as the recipe screen.
