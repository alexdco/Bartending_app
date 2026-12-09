# 0089. Party plan sharing with a co host

**Date**: 2026-12-09
**Status**: In Progress

## Summary

A signed in owner can turn on a read only link to one of their party plans and send it to a co host. Anyone with the link sees the live plan on the web without an account: the header, every drink's batch, and the merged shopping totals, and they can print it. The link works the same way as shared collections (spec 0073): a random code stored on the plan that dies when the owner turns sharing off, resets it, or deletes the plan. The build is two new columns on `party_plans`, a few Postgres functions, a new public page at `/{locale}/p/{token}`, and a share switch on the web and mobile plan screens.

## Requirements

**User stories**:
- As a host, I want to send my co host a link to the party plan so they can see what we're making and help shop.
- As a co host without an account, I want to open the link and see every batch and the shopping totals, in the unit I think in.
- As a co host, I want to print the plan to keep behind the bar.
- As a host, I want to kill a link I shared so people holding it lose access.

**Acceptance criteria**:
- **AC-1**: On a party plan's page (web `/{locale}/party/{id}`, mobile plan screen), a signed in (non guest) owner sees a "Share link" switch, off by default. Turning it on creates the link `{site origin}/{current locale}/p/{token}` and shows it with a Share action. On web, Share opens the system share sheet where `navigator.share` exists and copies the link otherwise, with the same "Link copied" and copy failure behavior as spec 0071 AC-2 and AC-3. On mobile it opens the native share sheet with the web URL, and the Share action is hidden when `EXPO_PUBLIC_SITE_URL` is unset or empty (spec 0071 AC-5). Turning the switch off asks "Turn off sharing? Anyone with the link will lose access." and "Reset link" asks "Reset link? The old link will stop working.", and on confirm the old link stops working at once. While a sharing change is saving, the switch and Reset link are disabled. A failed change reverts the switch and shows "Couldn't update sharing, try again". A `sign_in_required` reply shows the guest prompt. A guest sees "Sign in to share this plan" with a link to the account screen in place of the switch. On web, while offline (spec 0086), the switch and Reset link are disabled like the plan's other edit controls.
- **AC-2**: Opening `/{locale}/p/{token}` on web shows the plan without an account, as it is now (the owner's later edits show on the next load): the plan name, the party date when set, guest count, drinks per guest, the planned total and the actual sum of servings (spec 0072 AC-5), and "A party plan by {display name}" when the owner has an approved display name (spec 0068; the line is left out otherwise). Below it, each drink card shows its name, servings, dilution as read only text, and its batch computed exactly as on the owner's page (spec 0072 AC-6), and the merged shopping list follows spec 0072 AC-8 exactly (bottles, totals, counts, "as needed", the drinks each line serves). The page has no editing controls, no ticks, no "In your pantry" tags, and no send action.
- **AC-3**: The shared page has a unit control (`oz`, `ml`, `cl`, `l`) that starts at the plan's unit. Changing it recomputes every batch and the merged list in that unit (bottle sizes stay in ml, spec 0072 AC-8). It is screen state only: nothing is saved, and reloading starts at the plan's unit again.
- **AC-4**: The viewer's own mocktails mode (spec 0063) applies on the shared page exactly as spec 0072 AC-12 applies on the owner's: a drink that isn't mocktail safe shows the mode's hidden notice instead of its batch and is left out of the even split and the merged list. No batch or merged list renders until the mode is known.
- **AC-5**: A drink whose recipe can't be read shows "This drink is no longer available" with no Remove action. A drink at 0 servings shows "No servings for this drink in this plan" and one over 500 shows "Over 500 servings". Each is left out of the merged list, following the same rules as spec 0072 AC-7 and AC-13. When every drink is left out, the merged list shows "Nothing to shop for yet".
- **AC-6**: A token that never existed, was reset, belongs to a plan with sharing off, or belongs to a deleted plan or a deleted owner returns HTTP 404 with "This party plan isn't available. It may have been unshared or deleted." and a link to browse drinks. The response is the same for every reason, and a malformed token behaves the same way. If the server render succeeded but the client fetch then finds no plan (unshared in between), the page shows the same message in place of the plan.
- **AC-7**: The shared page has `robots: { index: false }`, is not in the sitemap, uses the plan name as `og:title`, and uses the first available drink's recipe card image (spec 0071 AC-8) as `og:image`, or the site default image when no drink is available. It sets no description and sets `twitter:card` to `summary_large_image`. It renders on every request with no data cache. The offline service worker never caches it, so offline the viewer gets the standard offline page (spec 0086).
- **AC-8**: On the shared page, a Print action prints a clean sheet: the header as text, the drink cards with their batches in the chosen unit, and the merged list, with no nav, unit control, or buttons (same `print:hidden` approach as spec 0072 AC-17).
- **AC-9**: When the plan's owner opens their own link, they see the same shared page plus an "Open your plan" link to `/{locale}/party/{id}`. Nobody else ever receives the plan id.
- **AC-10**: Only `set_party_plan_sharing` can create or clear a plan's token. A client can't write `share_token`, `shared_at`, or `user_id` through the table API, and a guest session gets `sign_in_required` even when calling the function directly. Every existing plan edit (header autosave, adding, removing, and editing drinks, plan order by last update, and sending to the shopping list) works exactly as before.
- **AC-11**: The shared page and its functions reveal no user id, email, plan id (except to the owner, AC-9), pantry, or shopping list data to a visitor. Another user's session can't change a plan's sharing (`not_found`). Deleting the plan, or the owner's account (including the idle guest cleanup, spec 0017), kills its link (AC-6).
- **AC-12**: The app sends `party_plan_shared` (with `action`: `enable` or `reset`) through a new shared `analytics.ts` builder, and `party_plan_printed` gains `source`: `owner` or `shared`. No plan name, token, or free text goes in any property.
- **AC-13**: Every new string is in all nine web and mobile locale files (`en`, `es`, `pt`, `fr`, `ru`, `hi`, `ja`, `ko`, `zh`), and every number uses the locale aware formatting from spec 0055. The share switch announces its state, and the unit control has a translated accessible label.

## Decision

**Chosen option**: Option 1: Two share columns on `party_plans`, read only through security definer functions, with the plan maths kept on the client

The token lives on the plan row, minted only by `set_party_plan_sharing`. The public page reads the plan header and its drink rows through `fetch_shared_party_plan`, then works out batches and the merged list in the browser with the same `partyPlan.ts` functions and the public `fetch_recipe_detail` the owner's page already uses.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

| Table | Column | Type | Rules |
|---|---|---|---|
| `party_plans` (altered) | `share_token` | `text` null | check `share_token ~ '^[A-Za-z0-9_-]{22}$'`; unique partial index `party_plans_share_token_key on (share_token) where share_token is not null` |
| | `shared_at` | `timestamptz` null | check `(share_token is null) = (shared_at is null)` |
| `party_plan_drinks` | none | | unchanged; read by visitors only through `fetch_shared_party_plan` |

- Existing rows get nulls (sharing off). Relationships are unchanged: a user has up to 50 plans, a plan has up to 5 drinks, and there is one link per plan.
- **Grant narrowing** (load bearing): `party_plans` today grants `select, insert, update, delete` to `authenticated` on the whole table, and a column grant does not narrow a table grant. The migration runs `revoke insert, update on public.party_plans from authenticated`, then `grant insert (name, party_date, guest_count, drinks_per_guest, unit)` and `grant update (name, party_date, guest_count, drinks_per_guest, unit)`. These are exactly the columns `createPartyPlan` and `updatePartyPlan` in `packages/shared/src/partyPlans.ts` write, and no other client, function, or migration writes `party_plans` (checked). `user_id` still fills from its `auth.uid()` default. `select` and `delete` stay table wide: `createPartyPlan`'s `insert ... select` needs select on the returned columns, and the invoker `fetch_shopping_list_items` joins `party_plans` for the plan name (it never selects `share_token`). Do not narrow `select`.
- **Touch trigger fix** (load bearing): `party_plan_drinks_touch_plan()` runs as invoker and does `update public.party_plans set updated_at = now()`. After the narrowing, `authenticated` has no update right on `updated_at`, so every drink add, remove, and edit would fail. The migration recreates it as `security definer` with `set search_path = ''` and `revoke all on function ... from public, anon, authenticated`, the same fix `collection_recipes_touch_collection` uses (`20261130140000_named_collections.sql`). The `before update` trigger that sets `new.updated_at` on the plan itself needs no change.
- Token: `translate(rtrim(encode(extensions.gen_random_bytes(16), 'base64'), '='), '+/', '-_')`, 22 characters, 128 random bits, no collision retry, minted only inside `set_party_plan_sharing` (the same expression as `set_collection_sharing`).

**State transitions** (sharing on one plan):
`private` (token null) → `shared` (enable: mint token, set `shared_at`) → `private` (disable: both null) · `shared` → `shared` with a new token (reset). Enable on a plan that is already shared returns the existing token unchanged (idempotent). Deleting the plan from any state removes the row and the link with it.

**API surface** (Postgres functions called with `rpc`, the table API under RLS, and Next routes):

| Operation | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `set_party_plan_sharing` | function, security definer, `volatile` | `p_plan_id uuid, p_action text` (`enable`, `disable`, `reset`) | `share_token text` (null after disable) | signed in owner, not guest; execute granted to `authenticated` only | `sign_in_required` · `invalid_action` · `not_found` (missing or not owner), all errcode `P0001` |
| `party_plan_id_for_token` | function, security definer, `stable`, internal | `p_token text` | `uuid` or null; null unless `p_token ~ '^[A-Za-z0-9_-]{22}$'` and a plan has `share_token = p_token` | execute granted to no client role | none |
| `fetch_shared_party_plan` | function, security definer, `stable` | `p_token text` | one row: `name, party_date, guest_count, drinks_per_guest, unit, owner_display_name text null, owned_plan_id uuid null, cover_recipe_id uuid null, cover_name text null, cover_base_name text null, drinks jsonb` | public; execute granted to `anon, authenticated` | zero rows means 404 (AC-6) |
| Owner plan read | existing `party_plans` select by id in `partyPlans.ts` | `id` | adds `share_token` to the selected columns and to the `PartyPlan` type | owner via RLS | unchanged |
| Drink recipe data | existing `fetch_recipe_detail(uuid, text)` per drink, through the existing `usePartyDrinkDetails` hook | `recipe_id`, locale | `RecipeDetail` or null | already granted to `anon, authenticated` | null means unavailable (AC-5) |
| Shared page | Next route `/[locale]/p/[token]` (`page.tsx`, `not-found.tsx`) | `token` | page and metadata | public | 404 (AC-6) |

`fetch_shared_party_plan` details:
- `drinks` is a jsonb array, ordered `created_at, recipe_id` (spec 0072 drink order), of `{ recipe_id, created_at, servings_override, dilution_level, custom_dilution_percent }`, built with `jsonb_agg(... order by ...)`, and `'[]'::jsonb` when the plan has no drinks. All five drinks come back whatever their recipe's state; the client decides availability from `fetch_recipe_detail` exactly as the owner's page does.
- `owner_display_name`: `(select dn.display_name from public.get_display_names(array[p.user_id]) dn)`, approved names only.
- `owned_plan_id`: `case when p.user_id = (select auth.uid()) then p.id end`.
- Cover: the first drink by `created_at, recipe_id` whose recipe has `deleted_at is null` (the same filter `fetch_shared_collection` uses). `cover_name` and `cover_base_name` are both `recipes.name`, exactly as `fetch_shared_collection` returns them, so no locale parameter is needed; the image alt text comes from `recipeCardName` on the server, as on `/c/[token]`.
- The drinks subquery filters `party_plan_drinks.plan_id` by the same resolved plan id, so the function can never return another plan's drinks (security definer skips RLS, so this `where` is the only gate).
- `where p.id = public.party_plan_id_for_token(p_token)`.
- Every function sets `search_path = ''` and revokes execute from `public` before granting the roles listed.

Shared client (`packages/shared`):
- `partyPlans.ts`: `setPartyPlanSharing(client, planId, action)`, `fetchSharedPartyPlan(client, token)` returning `SharedPartyPlan | null` (null for zero rows or a token failing `isShareToken`, so a malformed token never makes a request). It maps `drinks` into the same drink shape `planDrinkBatches` takes, so the maths runs unchanged.
- `partyPlanErrorReason` gains `sign_in_required`, `invalid_action`, and keeps `not_found`, per the explicit error return rule.
- Share URLs: move the body of `buildCollectionShareUrl` into a new `shareLinks.ts` as `buildShareUrl(origin, locale, kind: "c" | "p", token)`. `buildCollectionShareUrl` keeps its signature as a thin wrapper, and `buildPartyPlanShareUrl(origin, locale, token)` is the other wrapper.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Share switch | shown at all | `useSession().isLinked` on web and mobile (the same check `collection-sharing.tsx` uses on each app; there is always a session, so not linked means guest); else the guest prompt linking to the same account route the collections prompt uses |
| Share switch | on or off, current link | `PartyPlan.shareToken` from the owner plan read, replaced by the `set_party_plan_sharing` return value after a change. A plan restored from the offline persister (spec 0086) without the field reads as `null` (off); no cache version bump |
| Share link | site origin | web: an `origin` prop resolved on the server in `/[locale]/party/[id]/page.tsx`, the way `/saved/[id]` passes it to `collection-sharing.tsx` (spec 0071's source); mobile: `resolveMobileSiteUrl(process.env.EXPO_PUBLIC_SITE_URL)` |
| Share link | locale segment | the sharer's current app locale |
| Server guest check | is guest | `coalesce(auth.jwt() ->> 'is_anonymous', 'true')`, rejected unless `'false'` (a missing claim counts as a guest) |
| Shared page | 404 or page | server component calls `fetchSharedPartyPlan` with `supabasePublic` (anon role), wrapped in React `cache` so metadata and page share one call; null → `notFound()` |
| Shared page | name, date, guests, drinks per guest, plan unit | `fetch_shared_party_plan` columns, refetched client side under the query key `["shared-party-plan", token]` |
| Shared page | owner line | `fetch_shared_party_plan.owner_display_name`; line left out when null |
| Shared page | "Open your plan" | `owned_plan_id` from the client side fetch with the viewer's session (the server render is anon, so it is always null there) |
| Shared page | planned total, each drink's servings, actual sum | `guest_count × drinks_per_guest` and `splitServings` / overrides through `planDrinkBatches`, the same call the owner page makes |
| Shared page | which drinks count | drinks whose `RecipeDetail` loaded and, when the viewer's `useMocktailsQuery().mocktailsOnly` is true, are mocktail safe |
| Shared page | batches | `planDrinkBatches` → `computeBatch` with the drink's servings, its `dilution_level` / `custom_dilution_percent` (else the method default), the **view unit**, the part size from `partSizeUnitFor(view unit)`, and the current locale |
| Shared page | view unit | `useState` seeded from the plan's `unit`; never written anywhere |
| Shared page | merged list | `mergePartyList` over the batches; no pantry set and no tick map passed |
| Shared page | dilution text | the drink's saved level or the method default (spec 0054), labelled by a `dilutionLabel` helper lifted out of `PartyDrinkCard` (the `dilutionNone` / `dilutionCustom` / percent mapping it already does), used by both the editable and read only card |
| Shared page | unit control labels | the existing `batchUnitLabel` over `BATCH_UNITS` |
| Shared page | loading | the server render shows the header from its anon fetch; drink cards and the merged list show the existing `Spinner` until `useMocktailsQuery().ready` and every drink's detail query has settled; "Open your plan" appears once the client fetch returns (a brief delay is accepted) |
| Shared page | `og:title`, `og:image` | `name`; `/{locale}/recipes/{buildRecipeSlugPath(cover_recipe_id, cover_name, cover_base_name)}/opengraph-image`, null cover → site default |
| Shared page | browse link on 404 | `/search`, as `shared-collection-unavailable.tsx` does |
| Print analytics | `source` | `shared` from the shared page, `owner` from the plan page; a required property on `buildPartyPlanPrintedEvent`, and the one existing call site in `party-plan-page-client.tsx` is updated |
| Share analytics | `action` | the action just confirmed (`enable` or `reset`); disable sends no event |

**Key invariants**:
- `share_token` and `shared_at` are both null or both set. A token is unique and is created only by `set_party_plan_sharing`.
- Clients can write only the five header columns of `party_plans`. `user_id`, `share_token`, `shared_at`, `created_at`, and `updated_at` are never client written.
- No table policy ever grants a read by token. Shared access goes only through `fetch_shared_party_plan`, which takes an exact token.
- The shared page never forks the maths: batches and the merged list come from the same `partyPlan.ts` and `computeBatch` calls as the owner page. Only the unit and the missing pantry or tick state differ.
- Nothing derived is stored. The shared view is live: every load reads the current plan.
- Every existing plan behavior, and every existing collection sharing behavior, is unchanged.

**Security model**:
- `party_plans` and `party_plan_drinks` RLS policies are unchanged (owner only, guests included as `authenticated`). The only grant change is the narrowing above.
- `set_party_plan_sharing` checks ownership with `select ... for update` on the caller's row and raises `sign_in_required` for guests, so a guest can keep using plans privately but can't publish one. It writes only the two share columns.
- `fetch_shared_party_plan` returns only plan header fields, the approved display name, recipe ids with their per drink settings, and the cover recipe. Never a user id, email, pantry, or shopping list row. `owned_plan_id` goes only to the owner.
- Token guessing is not rate limited: 128 random bits make guessing infeasible, and every failure gives the same 404.
- Plan names and dates are user text shown to anyone holding the link, unscreened, on a `noindex` page left out of the sitemap. No compliance scope: no payment, health, or contact data.
- `/p/` is not added to `CACHED_PAGE_SECTIONS` in `apps/web/src/offline/sw-routes.ts`, so a revoked link never keeps working from a device cache.

**Configuration required**: none new. Mobile reuses `EXPO_PUBLIC_SITE_URL` from spec 0071.

**Error handling**: `setPartyPlanSharing` returns `{ ok: false, error: "sign_in_required" | "not_found" | "invalid_action" | "unknown" }` per the repo's explicit error return rule, and the UI maps each to the AC-1 messages. `unknown` goes to Sentry through the existing capture helpers. `fetchSharedPartyPlan` returns null for "not available" and throws only for network or server failures, which the page shows as a retryable error state.

**Critical test scenarios**:
- Happy path: a signed in owner with a 20 guest plan of three drinks turns sharing on, a browser with no session opens the link and sees the header, three batches, and the merged list with bottles, matching the owner's page in the same unit, verifies **AC-1**, **AC-2**
- Live view: the owner changes the guest count to 30, and the shared page shows the new servings and bottles on the next load, verifies **AC-2**
- Unit: the viewer switches from oz to ml, and every batch line and merged total changes while bottles stay "750 ml"; a reload starts at oz, verifies **AC-3**
- Mocktails: a viewer in mocktails only mode sees the hidden notice on an alcoholic drink, and the split runs over the remaining drinks, verifies **AC-4**
- Drink states: a moderated recipe shows the unavailable card with no Remove; a 1 guest × 1 drink plan over 3 drinks shows the no servings message on two drinks, verifies **AC-5**
- Reset and disable: the owner resets and the old link 404s while the new one works; the owner disables and both 404; a malformed token 404s with the same body, verifies **AC-1**, **AC-6**
- Owner view: the owner opening their own link sees "Open your plan"; a second signed in user sees no such link and `owned_plan_id` is null in the response, verifies **AC-9**, **AC-11**
- Metadata: the response has `noindex`, the plan name as `og:title`, the first available drink's card image, and the URL is absent from `sitemap.xml`; offline, the service worker serves the offline page, verifies **AC-7**
- Grant narrowing regression: header autosave, adding a drink, editing a drink's servings, removing a drink, and sending to the shopping list all still succeed, and the plans list still reorders by last edit, verifies **AC-10**
- Auth/permission: a client update of `share_token` or `shared_at` on its own plan is denied by grants; user B calling `set_party_plan_sharing` on A's plan gets `not_found`; a guest, or a JWT with no `is_anonymous` claim, gets `sign_in_required`; `anon` can't execute `set_party_plan_sharing` or `party_plan_id_for_token`; `fetch_shared_party_plan` output holds no user id; with two shared plans, each token returns only its own plan's drinks, verifies **AC-10**, **AC-11**
- Cascades: deleting the plan, or the owner's account, makes the link 404, verifies **AC-11**
- Pure helpers: `buildShareUrl` for both kinds, `fetchSharedPartyPlan` drink mapping, and the new error reasons in vitest, verifies **AC-1**, **AC-2**, **AC-10**

## Build plan

Tracer Bullet: task 1 runs one thin real thread (database, shared client, owner switch, public page) end to end on web; each later task thickens one segment. The schema change is small and designed whole, so it lands as one migration in task 1.

1. **Thread: migration, shared client, web switch, shared page.** One `begin; ... commit;` migration `supabase/migrations/<timestamp>_party_plan_sharing.sql`, with a timestamp later than the newest file in `supabase/migrations/` at build time (run by hand in the dashboard SQL editor): both columns with their checks, the unique partial index, the grant narrowing, the `party_plan_drinks_touch_plan` recreate as `security definer`, the three functions, and `notify pgrst, 'reload schema';` as the last statement before `commit`. Add `supabase/rollbacks/<timestamp>_party_plan_sharing_down.sql`, which drops the three functions, recreates the touch trigger function as invoker, restores `grant insert, update on public.party_plans to authenticated`, drops the index and both columns (live links then 404, which is accepted), and reloads the schema. Add a `supabase/tests/` checks file. Regenerate `database.types.ts`. In `packages/shared`: `shareLinks.ts`, the `partyPlans.ts` additions, the `shareToken` field on `PartyPlan`, and vitest tests. On web: a minimal Share link switch (enable plus showing the link) on the plan page, and `/[locale]/p/[token]` rendering the header, drink cards, and merged list read only, reusing `PartyDrinkCard` and `PartyMergedList` through a `readOnly` prop rather than new components. Satisfies **AC-2**, **AC-10**, **AC-11**
2. Web sharing control complete: extract a `share-link-control.tsx` from `apps/web/src/collections/collection-sharing.tsx` (strings, current token, and the sharing mutation passed in) and use it for both collections and party plans; disable and reset with confirms, saving and failure states, guest prompt, offline disabled, Share or copy through spec 0071's helpers. Satisfies **AC-1**
3. Shared page view states: viewer mocktails mode gating, the unavailable, zero servings, over 500, and empty merged list wording, and the view only unit control. Satisfies **AC-3**, **AC-4**, **AC-5**
4. Shared page edges: `not-found.tsx` and the client "no longer available" state, `generateMetadata` (noindex, og, twitter), `dynamic = "force-dynamic"`, kept out of `sitemap.ts` and `CACHED_PAGE_SECTIONS`, "Open your plan" for the owner, and Print with `print:hidden`. Satisfies **AC-6**, **AC-7**, **AC-8**, **AC-9**
5. Mobile: the same extraction from `apps/mobile/src/collections/collection-sharing.tsx` into a shared control, placed on `apps/mobile/src/party/party-plan-screen.tsx` with the native share sheet and the `EXPO_PUBLIC_SITE_URL` guard. Satisfies **AC-1**
6. Analytics: `buildPartyPlanSharedEvent` and the `source` property on `buildPartyPlanPrintedEvent`, with call sites on web and mobile. Satisfies **AC-12**
7. Strings in every web and mobile locale file, the switch's state announcement, and the unit control's label. Satisfies **AC-13**
8. Integration checks against the live schema: grant denial on the share columns, guest and cross user denial, the autosave and drink edit regression under the narrowed grants, reset killing the old token, and cascades. Satisfies **AC-10**, **AC-11**

## Consequences

**Positive**:
- A co host gets the full prep and shopping picture with no account, and the owner keeps full control over the link.
- No maths is duplicated: the public page runs the same shared functions as the owner page, so a fix to the batch engine reaches both.
- The grant narrowing also tidies today's table wide grants: clients can no longer name `user_id`, `created_at`, or `updated_at` in a write at all (RLS and the update trigger already kept those harmless).
- One share control per app now serves collections and party plans, so a third shared thing is cheap to add.

**Negative / tradeoffs**:
- A viewer in mocktails only mode, or using another unit, sees different totals from the owner. That is correct, but it can confuse two people comparing notes.
- Narrowing grants on a shipped table is the riskiest step. A missed client write path, or a trigger running as invoker, would break plan editing for everyone, hence the regression scenario and integration checks.
- The public page makes up to five `fetch_recipe_detail` calls per load, one per drink, rather than one combined read. That's bounded and the same cost as the owner's page.
- Plan names and dates are unscreened text visible to anyone holding the link.
- The shared link opens the browser even on a phone with the app installed (no universal links yet), and the page doesn't work offline.
- Extracting the share control touches the shipped collections sharing UI on both apps, which needs a quick check that collections sharing still behaves per spec 0073 AC-7.

**Neutral**:
- `/party` pages stay noindex and private; only `/p/{token}` is public.
- The migration is run by hand in the dashboard, like every recent migration, and the security advisor runs after it.

## Follow-up

- [ ] Universal links so shared plan and collection links open the app: scope feature 128 should cover `/p/{token}` as well as recipe links.
- [ ] Co host Save a copy or "send to my shopping list" if co hosts ask for it; both were left out to keep the link read only (scope Deferred).
- [ ] Revisit screening shared plan names (spec 0068 pipeline) if reports of abusive shared names appear (scope Deferred).
- [ ] Mobile shared plan view in the app, once feature 128 lands (scope Deferred).
