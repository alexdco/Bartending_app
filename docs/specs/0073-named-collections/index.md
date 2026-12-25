# 0073. Named collections

**Date**: 2026-11-30
**Status**: In Progress

## Summary

Anyone, guest or signed in, can make named lists of drinks ("Summer", "Tiki night", "To try") and save a recipe to several of them from the recipe page. Favorites stays exactly as it is and shows as the pinned first entry on a new Saved screen, so nothing is migrated and recommendations are untouched. A signed in owner can share a collection with a revocable link (a random code in the URL that dies when they turn sharing off or reset it). Anyone with the link can read it on the web and save their own copy. The work is two small tables, a handful of Postgres functions, and new screens on web and mobile. This link design is also the pattern party plan sharing (spec 0072) will reuse.

## Requirements

**User stories**:
- As someone browsing drinks, I want to save a recipe into my own named lists so I can find drinks again by occasion.
- As a host, I want to send a friend a link to my "Tiki night" list so they can see what I'm planning.
- As someone who receives a link, I want to read the list without signing in and keep my own copy.
- As an owner, I want to kill a link I shared so people who have it can no longer see my list.

**Acceptance criteria**:
- **AC-1**: The web nav item "Favorites" becomes "Saved" and links to `/{locale}/saved`. On mobile, the Account screen's favorites button becomes "Saved" and opens the `saved` stack screen. The Saved screen shows Favorites pinned first, then the user's collections, most recently updated first. Each row shows one thumbnail (the newest visible drink's photo, or the placeholder glass when it has none), the name, and the visible drink count through the existing i18n plural mechanism ("1 drink", "12 drinks"). Favorites cannot be renamed, deleted, or shared, and tapping it opens the existing Favorites page (`/{locale}/favorites` stays as it is). An empty Favorites shows "0 drinks" with the placeholder glass. With no collections, the screen shows the Favorites row and "Make your first collection" beside New collection. A failed load shows "Couldn't load your saved drinks" with a Retry button.
- **AC-2**: A guest or signed in user can create a collection from "New collection" on the Saved screen or in the chooser (AC-4). The name is trimmed and must be 1 to 60 characters and unique per user, ignoring case. Errors show inline and nothing is saved: empty ("Enter a name"), too long ("Use 60 characters or fewer"), duplicate ("You already have a collection called {name}"), and the 51st collection ("You can have up to 50 collections").
- **AC-3**: On a collection's page the owner can rename it (same rules and errors as AC-2) and delete it. Deleting asks "Delete {name}? This can't be undone, and any share link will stop working." and on confirm removes the collection, its drinks, and its link, then returns to the Saved screen. A failed delete keeps the user on the page and shows "Couldn't delete {name}, try again". A failed rename keeps the old name and shows "Couldn't rename {name}, try again".
- **AC-4**: On the web recipe page and the mobile recipe screen, a "Save to collection" icon sits on the hero beside the favorite heart and Share. It opens a chooser listing the user's collections (same order as AC-1, taken when the chooser opens and frozen until it closes, so ticks never reorder the list), each with a checkbox ticked when the recipe is in it. Ticking adds and unticking removes right away, with an optimistic update. A failed write reverts that tick and shows "Couldn't update {name}, try again". The chooser stays open for more ticks. "New collection" in the chooser creates the collection (AC-2 rules) and adds the recipe to it in one step. If the create succeeds but the add fails, the collection is kept and shows unticked, with "Created {name}, but couldn't add the drink". Adding a 201st drink fails with "{name} is full (200 drinks)" and the tick reverts. Adding a drink already in the collection is a no op success.
- **AC-5**: A collection's page lists its visible drinks newest added first, paged with the Favorites page size, each as the standard recipe card linking to the recipe page. The owner can remove a drink from the page; a failed remove puts the card back and shows "Couldn't remove {drink}, try again". An empty collection shows "No drinks yet. Use Save to collection on any recipe." An id that isn't one of the user's collections (deleted, someone else's, or malformed) shows "This collection isn't available" in the page with a link to Saved (client rendered, no HTTP 404).
- **AC-6**: In mocktails only mode (spec 0063), drinks that are not mocktail safe stay stored in every collection but are not shown: not on the collection page, the shared page, the Saved row counts, or the Saved thumbnails. Turning the mode off shows them again.
- **AC-7**: On a collection's page, a signed in (non guest) owner sees a "Share link" switch, off by default. Turning it on creates a link `{site origin}/{current locale}/c/{token}` and shows it with a Share action. On web, Share opens the system share sheet where `navigator.share` exists and copies the link otherwise, with the same "Link copied" and copy failure behavior as spec 0071 AC-2 and AC-3. On mobile it opens the native share sheet with the web URL, and the Share action is hidden when `EXPO_PUBLIC_SITE_URL` is unset or empty (spec 0071 AC-5). Turning the switch off asks "Turn off sharing? Anyone with the link will lose access." and "Reset link" asks "Reset link? The old link will stop working.", and on confirm the old link stops working at once. While a sharing change is saving, the switch and Reset link are disabled. A failed change reverts the switch and shows "Couldn't update sharing, try again". A `sign_in_required` reply shows the guest prompt below. A guest sees "Sign in to share this collection" with a link to the account screen in place of the switch.
- **AC-8**: Opening `/{locale}/c/{token}` on web shows, without needing an account, the collection's current name, "A collection by {display name}" when the owner has an approved display name (spec 0068; the line is left out otherwise), and its visible drinks newest added first, paged, each linking to the recipe page. A rename shows on the next load. The page has `robots: { index: false }`, is not in the sitemap, uses the collection name as `og:title`, and uses the newest drink's recipe card image (spec 0071 AC-8) as `og:image`, or the site default image when the collection is empty. It sets no description (counts depend on the viewer), and sets `twitter:card` to `summary_large_image`. The route renders on every request with no data cache, so a sharing change shows on the next load.
- **AC-9**: A token that never existed, was reset, belongs to a collection with sharing off, or belongs to a deleted collection or owner returns HTTP 404 with "This collection isn't available. It may have been unshared or deleted." and a link to browse drinks. The response is identical for every reason. If the server render succeeded but the client fetch then finds no collection (unshared in between), the page shows the same message in place of the list.
- **AC-10**: On the shared page, a visitor who is not the owner sees "Save a copy". It creates a new collection of their own holding every stored drink of the shared one (including drinks hidden by their mocktails mode), named the same, or "{name} (2)", "(3)" and so on when they already have that name, and then opens the copy. The copy is independent: the owner's later changes don't reach it. At 50 collections it fails with "You can have up to 50 collections". The owner sees "Manage this collection" (a link to their own collection page) in place of "Save a copy".
- **AC-11**: The database enforces every limit whatever the client sends: at most 50 collections per user, at most 200 drinks per collection, names 1 to 60 characters after trimming and unique per user ignoring case. Two writes racing past a limit never both succeed.
- **AC-12**: Deleting a recipe from the catalog removes it from every collection without error. Deleting an account, including the idle guest cleanup (spec 0017), deletes its collections, and their links then behave as AC-9. Copies other people saved are unaffected.
- **AC-13**: Another user's session can't read, create, change, or delete a user's collections or their drinks through the table API, and nobody can read a collection by guessing an id. A guest session can't turn on sharing even by calling the function directly. The shared page reveals no user id, email, or collection id to a visitor.
- **AC-14**: The app sends `collection_created`, `collection_recipe_added` (with `source`: `recipe_page` or `new_in_chooser`), `collection_shared` (with `action`: `enable` or `reset`), and `collection_copied` (with `recipe_count`) through the shared `analytics.ts` builders, with no collection names, tokens, or free text in any property. New collection in the chooser sends both `collection_created` and `collection_recipe_added` with `source: new_in_chooser` (the second only if the add succeeds).
- **AC-15**: Every new string is in every web and mobile locale file. The Save to collection icon has a translated accessible label ("Save {name} to a collection"), each chooser checkbox is labelled with its collection name, and the share switch announces its state.

## Decision

**Chosen option**: Option 1: Two owner scoped tables beside an unchanged favorites table, with a revocable share token read only through security definer functions

Collections live in `collections` and `collection_recipes` under the same owner RLS model as favorites and party plans. The share token is minted only by a Postgres function, and shared reads, copies, and sharing changes go through security definer functions, so no table policy ever exposes another user's row.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

| Table | Column | Type | Rules |
|---|---|---|---|
| `collections` | `id` | `uuid` PK | `default gen_random_uuid()` |
| | `user_id` | `uuid` not null | `default auth.uid()`; FK `auth.users(id)` **on delete cascade**; never in a client grant |
| | `name` | `text` not null | check `name = btrim(name)` and `char_length(name) between 1 and 60` |
| | `share_token` | `text` null | check `share_token ~ '^[A-Za-z0-9_-]{22}$'`; unique where not null |
| | `shared_at` | `timestamptz` null | check `(share_token is null) = (shared_at is null)` |
| | `created_at`, `updated_at` | `timestamptz` not null | `default now()`; `updated_at` set by trigger on update, and touched when a drink is added or removed |
| `collection_recipes` | `collection_id` | `uuid` not null | FK `collections(id)` **on delete cascade**; PK part |
| | `recipe_id` | `uuid` not null | FK `recipes(id)` **on delete cascade**; PK part |
| | `added_at` | `timestamptz` not null | `default now()` |

- Indexes: unique `(user_id, lower(name))`; unique partial `(share_token) where share_token is not null`; `(user_id, updated_at desc)` for the Saved list; `collection_recipes (recipe_id)` for the cascade and the chooser; `collection_recipes (collection_id, added_at desc)` for paging.
- Relationship: `collections` N:M `recipes` through `collection_recipes`. `favorites` is unchanged and not referenced.
- Limits by trigger, copying the party planner's locking pattern (`party_plans_enforce_limit`, `party_plan_drinks_enforce_limit` in `20261130130000_party_planner.sql`): `collections_enforce_limit` takes a per user advisory lock and raises `collection_limit` (errcode `P0001`) on the 51st row; `collection_recipes_enforce_limit` locks the parent row `for update` and raises `collection_recipe_limit` on the 201st.
- Touch: a row level `after insert or delete` trigger on `collection_recipes` sets the parent's `updated_at = now()`. At most 200 rows per statement, so the per row cost is accepted.
- Token: `translate(rtrim(encode(extensions.gen_random_bytes(16), 'base64'), '='), '+/', '-_')`, 22 characters, 128 random bits, no collision retry. Minted only inside `set_collection_sharing`. The checks file confirms `extensions.gen_random_bytes` exists on the project.
- Token lookup: an internal `collection_id_for_token(p_token text) returns uuid` (security definer, execute granted to no client role) returns null unless `p_token ~ '^[A-Za-z0-9_-]{22}$'`, else the id `where share_token = p_token`. `fetch_shared_collection`, `fetch_shared_collection_recipes`, and `copy_shared_collection` all use it, so a token with sharing off or a malformed token behaves the same everywhere.
- Copy: `copy_shared_collection` takes the same per user advisory lock as `collections_enforce_limit` before choosing the name (so a concurrent create can't take it), inserts the collection, then inserts all drinks in one `insert ... select`.

**State transitions** (sharing on one collection):
`private` (token null) → `shared` (enable: mint token, set `shared_at`) → `private` (disable: both null) · `shared` → `shared` with a new token (reset). Enable on an already shared collection returns the existing token unchanged (idempotent). Delete from any state removes the row.

**API surface** (Supabase table API under RLS, plus Postgres functions called with `rpc`):

| Operation | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| Create collection | `insert collections` | `name` | row | any session (guest included) | `23505` duplicate name · `23514` invalid name · `collection_limit` |
| Rename collection | `update collections` | `id`, `name` | row | owner | `23505` · `23514` |
| Delete collection | `delete collections` | `id` | none | owner | none (0 rows when not found) |
| Add drink | `insert collection_recipes` (`on conflict do nothing`) | `collection_id`, `recipe_id` | none | owner of the collection | `collection_recipe_limit` · `23503` unknown recipe |
| Remove drink | `delete collection_recipes` | `collection_id`, `recipe_id` | none | owner of the collection | none |
| Chooser ticks | `select collection_recipes(collection_id)` where `recipe_id = $1` | `recipe_id` | collection ids containing it | owner (RLS scoped) | none |
| `fetch_collections` | function, security invoker | `p_mocktails_only boolean` | `id, name, visible_count int, cover_image_url text, share_token text, updated_at` ordered `updated_at desc` | any session | none |
| `fetch_favorites_summary` | function, security invoker | `p_mocktails_only boolean` | `visible_count int, cover_image_url text` (one row) | any session | none |
| `fetch_collection_recipes` | function, security invoker | `p_collection_id uuid, p_locale text, p_page_limit int, p_page_offset int, p_mocktails_only boolean` | same columns as `fetch_favorite_recipes` (`id, name, image_url, alcoholic_status, base_name`) ordered `added_at desc` | owner (RLS) | none (empty when not owner) |
| `set_collection_sharing` | function, security definer | `p_collection_id uuid, p_action text` (`enable`, `disable`, `reset`) | `share_token text` (null after disable) | signed in owner, not guest | `sign_in_required` · `not_found` (not owner or missing) · `invalid_action` |
| `fetch_shared_collection` | function, security definer, granted to `anon, authenticated` | `p_token text` | `name, owner_display_name text null, owned_collection_id uuid null, cover_recipe_id uuid null, cover_name text null, cover_base_name text null` | public | zero rows → 404 |
| `fetch_shared_collection_recipes` | function, security definer, granted to `anon, authenticated` | `p_token text, p_locale text, p_page_limit int, p_page_offset int, p_mocktails_only boolean` | same columns as `fetch_collection_recipes` | public | zero rows when token unknown |
| `copy_shared_collection` | function, security definer, granted to `authenticated` | `p_token text` | `new_collection_id uuid, copied_count int` | any session (guest included) | `not_found` · `own_collection` · `collection_limit` |
| Shared page | Next route `/[locale]/c/[token]` | `token` | page, metadata | public | 404 (AC-9) |
| Saved pages | Next routes `/[locale]/saved`, `/[locale]/saved/[id]`; mobile `saved/index`, `saved/[id]` | `id` | pages | any session | not found state when the id isn't the user's |

Every function sets `search_path = ''`, revokes execute from `public`, and grants only the roles listed. Page sizes clamp like `fetch_favorite_recipes` (1 to 50, offset at least 0). The mocktail filter is the same `r.id in (select ms.id from public.mocktail_safe_recipes ms)` clause, applied before limit and offset and inside `visible_count` and the cover choice.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Saved row | thumbnail | `fetch_collections.cover_image_url`: `recipes.image_url` of the newest `added_at` drink passing the mocktail filter; null → placeholder glass |
| Saved row | drink count | `fetch_collections.visible_count`, counted with the mocktail filter |
| Saved Favorites row | thumbnail and count | `fetch_favorites_summary` over `favorites` ordered `created_at desc`, same filter |
| Saved list, chooser | order | `collections.updated_at desc` |
| Chooser | tick state | `collection_recipes` rows for this `recipe_id` (RLS limits them to the user) |
| Any list | mocktails flag | the client's existing mocktails query state (`useMocktailsQuery`), passed as `p_mocktails_only` |
| Any list | drink names | `fetch_*_recipes` with `p_locale` = the app's current locale, resolved by `resolve_locale` |
| Recipe card link | recipe path | `buildRecipeSlugPath(id, name, baseName)` from the returned columns |
| Share link | site origin | web: the same absolute URL source spec 0071 uses for recipe sharing; mobile: `EXPO_PUBLIC_SITE_URL` |
| Share link | locale segment | the sharer's current app locale |
| Share link | token | `set_collection_sharing` return value, else `fetch_collections.share_token` |
| Guest check (UI) | is guest | the session user's `is_anonymous` |
| Guest check (server) | is guest | `coalesce(auth.jwt() ->> 'is_anonymous', 'true')`, rejected unless `'false'` |
| Shared page | name | `collections.name` via `fetch_shared_collection` |
| Shared page | owner line | `get_display_names(array[user_id])` inside `fetch_shared_collection` (approved `user_preferences.display_name` only) |
| Shared page | Manage vs Save a copy | `fetch_shared_collection.owned_collection_id`, set only when `auth.uid()` is the owner; fetched client side with the viewer's session |
| Shared page | `og:image` | `/{locale}/recipes/{buildRecipeSlugPath(cover_recipe_id, cover_name, cover_base_name)}/opengraph-image`, newest stored drink with no mocktail filter (server render has no viewer mode); null → site default `/{locale}/opengraph-image` |
| Shared page | 404 vs page | server component calls `fetch_shared_collection` with the anon role; zero rows → `notFound()` |
| Copy | new name | inside `copy_shared_collection`: the shared name if free for the caller (ignoring case), else the lowest `n ≥ 2` with `"{base} ({n})"` free, where `base` is the name cut so the result fits 60 characters |
| Copy | drinks | every `collection_recipes` row of the source, inserted with fresh `added_at` that keeps the source order |
| Copy analytics | `recipe_count` | `copy_shared_collection.copied_count` (rows inserted) |
| Chooser analytics | `source` | `new_in_chooser` when the add came from the chooser's New collection step, else `recipe_page` |

**Key invariants**:
- A collection belongs to exactly one user; a drink appears at most once per collection.
- `share_token` and `shared_at` are both null or both set; a token is unique and only ever created by `set_collection_sharing`.
- Clients can never write `user_id`, `share_token`, or `shared_at`. Supabase grants all rights on new public tables to `anon` and `authenticated` by default, and a column grant does not narrow a table grant, so the migration first runs `revoke all on public.collections, public.collection_recipes from anon, authenticated`, then grants `authenticated`: on `collections`, `select` (all columns) and `delete`, `insert (name)`, `update (name)`; on `collection_recipes`, `select`, `insert (collection_id, recipe_id)`, `delete`.
- Limits (50, 200) and name rules hold under concurrency (locking triggers plus the unique index).
- Nothing derived is stored: counts, covers, and copy names are computed at read or write time.
- Favorites data and every function that reads `favorites` are unchanged.

**Security model**:
- `collections`: RLS select, insert, update, delete `to authenticated` using `(select auth.uid()) = user_id`; insert also `with check` the same. Guests are `authenticated` with `is_anonymous = true`, so they get full private use.
- `collection_recipes`: RLS select and delete `using (exists (select 1 from public.collections c where c.id = collection_id and c.user_id = (select auth.uid())))`; insert `with check` the same `exists`. No update policy.
- No policy ever grants read by `share_token`. Shared access goes only through `fetch_shared_collection` and `fetch_shared_collection_recipes`, which take an exact token and return only name, approved display name, and recipe columns. `owned_collection_id` is returned only to the owner.
- `set_collection_sharing` checks ownership, and raises `sign_in_required` when `coalesce(auth.jwt() ->> 'is_anonymous', 'true') <> 'false'`, so a missing claim is treated as a guest. `copy_shared_collection` inserts as `auth.uid()`, so the limit trigger and name rules still apply.
- No compliance scope: no payment or health data. Collection names are user text shown publicly only to people holding the link; there is no screening (see rationale), and pages are noindex.
- Token guessing is not rate limited: 128 random bits make guessing infeasible, and the 404 is the same for every failure.

**Configuration required**: none new. Mobile reuses `EXPO_PUBLIC_SITE_URL` from spec 0071.

**Error handling**: `packages/shared/src/collections.ts` maps Postgres errors to explicit results (`{ ok: false, error: "duplicate_name" | "invalid_name" | "collection_limit" | "collection_recipe_limit" | "sign_in_required" | "not_found" | "own_collection" | "unknown" }`) per the repo's explicit error return rule; the UI maps each to the AC messages. `unknown` goes to Sentry through the existing capture helpers.

**Critical test scenarios**:
- Happy path: guest creates "Summer", ticks two recipes in the chooser, sees them newest first and on the Saved row with count 2, verifies **AC-1**, **AC-2**, **AC-4**, **AC-5**
- Share round trip: signed in owner enables sharing, a session with no account opens the link and sees name, owner line, and drinks; owner resets, the old link 404s and the new one works; owner disables, both 404, verifies **AC-7**, **AC-8**, **AC-9**
- Copy: a second user copies a shared collection whose name they already use and gets "Summer (2)" with every stored drink; owner then adds a drink and the copy is unchanged; owner sees Manage, not Save a copy, verifies **AC-10**
- Limits under race: two parallel inserts at 49 collections leave exactly 50; two parallel adds at 199 drinks leave exactly 200, verifies **AC-11**
- Mocktails: an alcoholic drink in a collection is hidden from the page, count, cover, and shared page in mocktails mode but is still copied, verifies **AC-6**, **AC-10**
- Cascades: deleting a recipe drops it from collections; deleting the owner makes the link 404, verifies **AC-12**
- Auth/permission: user B selecting, updating, or deleting user A's `collections` or `collection_recipes` gets zero rows; B inserting into A's collection is rejected; a guest calling `set_collection_sharing`, or a JWT with no `is_anonymous` claim, gets `sign_in_required`; a client insert or update of `user_id` or `share_token` is denied by grants; the `anon` role can't touch either table directly; `fetch_shared_collection` output contains no user id, verifies **AC-13**
- Pure helpers: error mapping and share URL building (`buildCollectionShareUrl(origin, locale, token)`) in vitest, verifies **AC-7**, **AC-11**

## Build plan

Tracer Bullet: the first task runs one thin real thread (database, shared client, web) end to end; each later task thickens one segment. The schema is small and designed whole, so it lands as one migration in task 1.

1. **Thread: schema, shared client, web Saved and collection pages.** One `begin; ... commit;` migration (run by hand in the dashboard SQL editor) with both tables, constraints, indexes, column grants, RLS, the `updated_at` and touch triggers, both limit triggers, and all eight functions in the API table; a matching `supabase/rollbacks/` file and a `supabase/tests/` checks file. Regenerate `database.types.ts`. Add `packages/shared/src/collections.ts` (data access, error mapping, `buildCollectionShareUrl`) with vitest tests. Web `/[locale]/saved` (reusing the Favorites page's session bootstrap) with the pinned Favorites row and collection rows, "New collection", and `/[locale]/saved/[id]` listing drinks with remove, rename, and delete. Nav label becomes "Saved", satisfies **AC-1**, **AC-2**, **AC-3**, **AC-5**, **AC-11**, **AC-12**, **AC-13**
2. Web chooser: Save to collection icon on the recipe hero, the chooser with optimistic ticks, failure revert, and New collection in place, satisfies **AC-4**
3. Web mocktails behavior wired through every list, count, and cover, satisfies **AC-6**
4. Web sharing: the switch, guest prompt, confirm dialogs, Reset link, and Share or copy reusing spec 0071's share helpers, satisfies **AC-7**
5. Web shared page `/[locale]/c/[token]`: server metadata and 404 via `fetch_shared_collection` (anon role), client list and owner check with the viewer's session, rendered dynamically with no data cache (`dynamic = "force-dynamic"`), noindex, og tags, kept out of `sitemap.ts`, satisfies **AC-8**, **AC-9**
6. Web Save a copy and Manage this collection, satisfies **AC-10**
7. Mobile: `saved` and `saved/[id]` stack screens, Account button renamed, chooser on the recipe screen, mocktails filtering, and sharing with the native share sheet, all on the shared hooks, satisfies **AC-1** to **AC-7**
8. Analytics builders in `analytics.ts` and calls on web and mobile, satisfies **AC-14**
9. Strings in every web and mobile locale file, accessible labels, satisfies **AC-15**
10. Integration checks against the live schema for cross user denial, guest sharing denial, limit races, cascades, and token reset, satisfies **AC-11**, **AC-12**, **AC-13**

## Consequences

**Positive**:
- Recommendations, the detail page `is_favorited` flag, and every favorites function keep working untouched.
- The token and security definer read pattern is reusable as is for party plan sharing (spec 0072 follow up).
- Guests get the full private feature, and their lists follow them when they create an account (in place upgrade, spec 0008).

**Negative / tradeoffs**:
- Two saving concepts (the heart and collections) to explain; the pinned Favorites row softens it but doesn't remove it.
- Eight new functions to keep in step when recipe read shapes change (the next `base_name` style column change must update `fetch_collection_recipes` and `fetch_shared_collection_recipes` too).
- Shared names are unscreened public text. Abuse is limited by noindex and link only reach, but an offensive name can sit on a page someone was sent.
- The `og:image` ignores the viewer's mocktails mode, so a preview may show an alcoholic drink.
- Shared links open on web only; on a phone with the app installed, the link still opens the browser.

**Neutral**:
- `/favorites` keeps working; only the nav label and its destination change.
- The migration is run by hand in the dashboard, like every recent migration.

## Follow-up

- [ ] Party plan sharing with a co host (scope feature 95 follow up) should reuse `set_*_sharing` and `fetch_shared_*` from this spec.
- [ ] Universal links (iOS associated domains, Android app links) so shared links open the app; a separate decision.
- [ ] Revisit screening shared collection names (spec 0068 pipeline) if reports of abusive shared names appear.
- [ ] Manual reorder inside a collection (`position` column) if users ask for menu style ordering.
