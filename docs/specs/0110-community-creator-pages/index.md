# 0110. Community creator pages

**Date**: 2026-12-28
**Status**: In Progress

## Summary

Every person whose community recipe is live gets a public page, on web and mobile, that lists their recipes with ratings and shows a few stats: how many recipes, their overall rating, and how many comments those recipes drew. The page lives at a short random address that never changes, the "Submitted by" credit on a recipe links to it, and the person can hide it from their account screen. A page only appears once the person's display name has actually passed screening (spec 0068), so no unchecked name is ever headlined. Nothing is stored as a counter: the stats are worked out from the existing recipes, ratings, and comments each time the page is read.

## Rationale

Reasoning, options, and the current state audit: see [rationale.md](rationale.md).

## Requirements

**User stories**:
- As a reader, I want to tap "Submitted by Ana" and see everything Ana made, so that I can find more drinks from someone whose taste I trust.
- As a contributor, I want a page that shows my recipes and how people rated them, so that my work is credited in one place.
- As a contributor, I want to hide my page whenever I like, so that I control how visible I am.
- As the product, I want creator pages indexed by search engines with only screened names on them, so that they bring visitors without becoming a moderation risk.

**Acceptance criteria**:
- **AC-1**: A live creator page opens at `/{locale}/creators/{publicId}` on web and at the `creator/[publicId]` stack screen on mobile. Its header shows the approved display name, "Contributor since {month year}" (locale formatted, from `creator_pages.created_at`), the recipe count, the overall rating, and the comment count. The overall rating is the average score of every rating on the creator's counted recipes (so it is weighted by rating count), shown to one decimal with its rating count, or "Not enough ratings yet" when there are fewer than 3 ratings. Counts use plural forms through i18n.
- **AC-2**: Below the header, the creator's counted recipes list newest first (`recipes.created_at desc, id desc`), in pages of `FAVORITES_PAGE_SIZE` with a "Load more" button that hides once a page returns fewer rows than the page size. Each card shows the recipe's translated name, its image (or the placeholder glass), and its own average and rating count the way the recipe page shows them, and opens the recipe.
- **AC-3**: A page is live for a viewer only when all of these hold: a `creator_pages` row exists for the `publicId`; `hidden` is false; the person's `user_preferences.display_name` is not null; their moderation row's `screened_at` is not null; `user_preferences.submissions_blocked_at` is null; the person has at least one live community recipe (`source = 'community'`, `submitted_by` = them, `deleted_at is null`); and the viewer has not blocked them. Otherwise everyone but the owner gets a not found result identical to an id that never existed: the web `notFound()` page with a 404 status, and the mobile not found state.
- **AC-4**: On the recipe page (web and mobile), the "Submitted by {name}" credit links to the creator page whenever that page is live for the current viewer. Otherwise it stays the plain text it is today, including "Submitted by a community member".
- **AC-5**: The owner can hide or show their page from the account screen on web and mobile. The change is saved at once and applies on the next load of any page or credit. A hidden page is not found for everyone else, its credits go back to plain text, and it leaves the sitemap. Showing it again restores the same URL.
- **AC-6**: The owner can open their own page whenever they have a `creator_pages` row, even when it isn't live. When it isn't live, a banner above the header says why, using the status from AC-7, and the web page carries `robots: { index: false }`. The owner always gets the full header stats and recipe list, computed the same way as for anyone else (mocktails only mode applies). When they have no approved name, the header shows "Your name isn't approved yet" in place of a name. When it is live, the owner sees the normal page.
- **AC-7**: The account screen (web and mobile) shows a "Creator page" section only to a person who has a `creator_pages` row. The section has a Show or Hide switch, a "View my page" link, and one status line, picked in this order: `submissions_blocked` ("Your page isn't available right now."), `name_pending` ("Your page appears once your display name is approved."), `no_live_recipe` ("Your page appears when one of your recipes is live."), `hidden` ("Your page is hidden. Only you can see it."), `live` ("Your page is public.").
- **AC-8**: A person's `creator_pages` row, and with it their `publicId`, is created when their first community recipe goes live, and once by a backfill for today's authors. `publicId` is 10 random characters from `abcdefghijkmnpqrstuvwxyz23456789`, never changes (renames included), and is the only identifier on the page, in its URL, its JSON-LD, its share card, and analytics. The auth user id never appears on any creator surface.
- **AC-9**: `screened_at` is set whenever screening allows a name (`record_display_name_screening`) or an admin approves one (`admin_approve_display_name`). A name that is still waiting for the spec 0068 backfill has no `screened_at` and so does not qualify. Candidates, statuses, and flag notes are never readable through any creator function.
- **AC-10**: In mocktails only mode (spec 0063), the list, the recipe count, the overall rating, and the comment count cover only mocktail safe recipes (`mocktail_safe_recipes`). A live creator with no mocktail safe recipe shows the header with zero counts and "No mocktails from {name} yet", not a not found page. On web the server HTML and JSON-LD are always unfiltered. While mocktails only is on and the filtered data is loading, the header stats and list show their loading state, never the unfiltered numbers.
- **AC-11**: A viewer who has blocked the creator (`user_blocks` with `blocker_id` = viewer, `blocked_id` = creator) gets not found on that page, and that creator's credits are plain text for them. The creator's recipes still show in search and on their own recipe pages, as today.
- **AC-12**: While `submissions_blocked_at` is set, the page is not found for everyone else and the owner's status is `submissions_blocked`. Lifting the block brings the page back with the same URL. Approved recipes stay in the catalog as today.
- **AC-13**: The comment count is the number of comments a guest can see on the creator's counted recipes: `moderation_status = 'approved'`, on a recipe with `deleted_at is null`, and either a body or at least one approved photo. It is the same number for every viewer and on the server rendered page.
- **AC-14**: A live web page is server rendered and has a title and description, a canonical URL and `hreflang` alternates for the launched locales (the same pattern as `sitemap.ts`), ProfilePage JSON-LD whose `mainEntity` is a Person (name, url, identifier = `publicId`, `dateCreated` = contributor since), and a generated share card (name, recipe count, overall rating). `sitemap.ts` lists every page that is live for a guest. A page that isn't live for a guest returns 404 and never appears in the sitemap.
- **AC-15**: The page has a share action: the native share sheet on mobile (the recipe share pattern) and Web Share with a copy link fallback on web (the `recipe-share-actions` pattern). The shared URL is `{site url}/{locale}/creators/{publicId}`.
- **AC-16**: Tapping a `https://<host>/<locale>/creators/<publicId>` link in another app opens the mobile creator screen when a build carrying the new claim is installed, on every host and locale spec 0105 claims. The Apple and Android association files and `app.json` claim an exact `/<locale>/creators/` prefix per supported locale, and spec 0105's AC-12 guard test covers the new prefixes. Every other path keeps opening in the browser.
- **AC-17**: PostHog receives `creator_page_viewed` (`public_id`, `is_owner`, `recipe_count`), `creator_credit_tapped` (`recipe_id`, `public_id`), and `creator_page_visibility_changed` (`hidden`), on web and mobile, with no display name in any event.
- **AC-18**: Every new string exists in all nine locales on both apps. A failed page load shows "Couldn't load this page" with Retry (not the not found state), and a failed "Load more" keeps the loaded rows and shows Retry under them. A failed hide or show reverts the switch and shows an error toast.
- **AC-19**: Clients have no table grants on `creator_pages`. Only the owner, signed in with a non anonymous session, can change `hidden`, through `set_creator_page_hidden`. No public function reveals another person's `hidden` value, status, user id, or whether a hidden or not live `publicId` exists.

## Decision

**Chosen option**: Option 1: a small `creator_pages` identity table, a `screened_at` fact on the existing name moderation row, and security definer read functions that work out the page and its stats from existing data on every read.

The page's existence is decided in one SQL helper, so web, mobile, credits, the sitemap, and the share card all apply the same seven conditions, and nothing about a hidden or not live creator leaks.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.claude/skills/supabase-postgres-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.claude/skills/nextjs-app-router-patterns/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.claude/skills/react-native-best-practices/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.claude/skills/posthog-instrumentation/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`)

## Feature design

### Data model

**`creator_pages`** (new, 1:1 with users, no client grants):

| Column | Type | Null | Notes |
|---|---|---|---|
| `user_id` | uuid PK, FK `auth.users(id) on delete cascade` | no | |
| `public_id` | text, unique, check `public_id ~ '^[a-km-np-z2-9]{10}$'` | no | Default `public.new_creator_public_id()` |
| `hidden` | boolean, default `false` | no | The owner's privacy switch |
| `created_at` | timestamptz, default `now()` | no | "Contributor since" |
| `updated_at` | timestamptz, default `now()` | no | Bumped by `set_creator_page_hidden` |

RLS is enabled with no policies, and `revoke all on public.creator_pages from anon, authenticated`. Every read and write goes through the functions below.

**`user_display_name_moderation`** (existing, spec 0068): add `screened_at timestamptz null`. It is set to `now()` in the allow branch of `record_display_name_screening` and in `admin_approve_display_name` (both `create or replace`, nothing else in them changes). It is never cleared. A name that was cleared or reset leaves `display_name` null, which already fails AC-3.

**Existing tables read, unchanged**: `recipes` (`source`, `submitted_by`, `deleted_at`, `created_at`; the existing `recipes_submitted_by_idx` serves the lookups), `ratings` (`recipe_id`, `score`), `comments` (`recipe_id`, `moderation_status`, `body`), `comment_photos` (`comment_id`, `moderation_status`), `user_preferences` (`display_name`, `submissions_blocked_at`), `user_blocks` (`blocker_id`, `blocked_id`), `mocktail_safe_recipes`.

**Relationships**: `creator_pages` 1:N `recipes` through `recipes.submitted_by = creator_pages.user_id` (community recipes only). `ratings` and `comments` are each N:1 `recipes`.

**Id generation**: `new_creator_public_id()` (volatile, `set search_path = ''`) builds 10 characters from `extensions.gen_random_bytes`, each byte mapped `% 32` onto the alphabet in AC-8 (32 characters, so no modulo bias). Uniqueness is enforced by the constraint. The trigger and the backfill insert with `on conflict (user_id) do nothing` and retry up to 5 times on a `public_id` unique violation. At about 50 bits, a collision is not expected in practice.

**Creation trigger**: `recipes_ensure_creator_page` runs `after insert or update of submitted_by, deleted_at on public.recipes for each row when (new.source = 'community' and new.submitted_by is not null and new.deleted_at is null)`. It calls a security definer function (`set search_path = ''`) that inserts the `creator_pages` row if it is missing. It never deletes or changes a row: a person keeps their `publicId` even if every recipe is later removed. It can never fail the approval: if all 5 id attempts collide, or anything else in the insert fails, it catches the error, raises a `warning`, and returns. The row is then created by that person's next approval or restore.

**Which rows count**: a community `recipes` row exists only once an admin approves a submission (`admin_approve_recipe_submission` through `admin_upsert_recipe`, which inserts with `source = 'community'` and `submitted_by`). Pending submissions live in `recipe_submissions`, and personal recipe versions live in their own table, so neither ever creates a page or counts toward one. A restored recipe (`deleted_at` cleared) fires the trigger through `update of deleted_at`.

**Rows for anyone with a live recipe**: the trigger and the backfill also create rows for people with no approved name or with `submissions_blocked_at` set. That is intended: they see the Creator page section with their status line (AC-7), and their page stays not found for everyone else.

**Backfill**: in the same migration, one insert per distinct `submitted_by` of community recipes with `deleted_at is null`, `created_at` set to that person's oldest such recipe's `created_at` (so today's authors get a truthful "Contributor since").

### State

A page has no stored state. Its status for a given viewer is derived on every read:

```
no creator_pages row                              → not found (no owner section either)
submissions_blocked_at set                        → submissions_blocked
display_name null or screened_at null             → name_pending
no live community recipe                          → no_live_recipe
hidden                                            → hidden
otherwise                                         → live (not found only for a viewer who blocked them)
```

The first matching line wins. That order is also the owner's status (AC-7). Every status but `live` is not found for everyone except the owner.

### API surface

All functions are `language sql stable` (except the two writes), `security definer set search_path = ''`, read `(select auth.uid())` for the viewer, have execute revoked from `public`, and are granted as listed. The AC-3 rule lives in exactly two private helpers: `creator_page_status` (the person's own state) and `creator_page_visibility` (that state plus the viewer). Every read path, the credit link included, decides through `creator_page_visibility` and nothing else. No function in this spec returns a user id: each public RPC resolves `p_public_id` to `user_id` internally.

| Function | Kind | Key inputs | Key outputs | Grant | Key errors |
|---|---|---|---|---|---|
| `creator_page_status(p_user_id uuid)` | private helper | the creator's user id | text: `submissions_blocked`, `name_pending`, `no_live_recipe`, `hidden`, `live` (state table above) | none (called by the helpers and RPCs below) | none |
| `creator_page_visibility(p_user_id uuid)` | private helper | the creator's user id (the viewer is `auth.uid()`) | text: `owner` when the viewer is the creator (any status); `public` when the status is `live` and the viewer has no `user_blocks` row blocking the creator; otherwise `none` | none | none |
| `comment_guest_visible(p_comment_id uuid)` | private helper | comment id | boolean: `c.moderation_status = 'approved'`, the comment's recipe has `deleted_at is null`, and either `c.body is not null` or a `comment_photos` row for it has `moderation_status = 'approved'`. It reads no `auth.uid()` and no admin check, which is why `can_view_comment` (viewer dependent: it passes the author's own and an admin's pending items) can't be reused. Keep it in step with any later change to the guest branch of `comment_own_visible` and `photo_own_visible` | none | none |
| `get_creator_page` | RPC | `p_public_id text`, `p_mocktails_only boolean default false` | at most one row: `public_id`, `display_name text null` (null only for the owner with no approved name), `contributor_since timestamptz`, `recipe_count int`, `rating_average numeric(2,1) null` (null when `rating_count < 3`), `rating_count int`, `comment_count int`, `is_owner boolean`, `owner_status text null` (set only when `is_owner`). Returns a row when visibility is `owner` or `public` | `anon`, `authenticated` | none: zero rows means not found (unknown id, not live, or blocked by the viewer, all alike) |
| `fetch_creator_recipes` | RPC | `p_public_id text`, `p_locale text`, `p_page_limit int` (clamped `least(greatest(p_page_limit, 1), 50)`), `p_page_offset int` (clamped to 0 to 10,000), `p_mocktails_only boolean default false` | rows shaped like the card fields `fetch_collection_recipes` returns (`id`, `name` through `resolve_locale`, `image_url`, `alcoholic_status`, `base_name`), plus `rating_average numeric(2,1) null`, `rating_count int`, `created_at`. Its own definer query (it can't call `fetch_collection_recipes`, which is invoker and scoped to the caller's collections) | `anon`, `authenticated` | none: zero rows when visibility is `none` |
| `fetch_recipe_detail` | RPC (existing, recreated) | unchanged | adds `creator_public_id text null`: the author's `public_id` when `creator_page_visibility(submitted_by) in ('owner', 'public')`, else null (a left join on `creator_pages`) | unchanged | unchanged |
| `get_my_creator_page()` | RPC | none | at most one row: `public_id`, `hidden`, `status`. The client builds the "View my page" link with `creatorPagePath` | `authenticated` | zero rows for anonymous sessions and people with no row |
| `set_creator_page_hidden(p_hidden boolean)` | RPC, volatile | `p_hidden` | `hidden boolean` | `authenticated` | `anonymous_not_allowed`, `no_creator_page` |
| `list_live_creator_pages()` | RPC | none | rows of `public_id`, `last_modified timestamptz` (newest counted recipe's `created_at`), only pages whose status is `live` (blocks don't apply to a guest), ordered `last_modified desc, public_id`, limit 50,000 | `anon`, `authenticated` | none |

`fetch_recipe_detail` changes its return type, so it is dropped and recreated from its latest definition (`20261216120000_strength_data_upkeep.sql`) with the one extra column and nothing else changed. The plain "Submitted by {name}" text keeps coming from `recipe_submitted_by_name` exactly as spec 0068 defines it. This spec gates only the page and the link, not the credit text.

**Averages**: both the header and the per recipe averages are `round(avg(score)::numeric, 1)` in SQL (Postgres rounds halves away from zero, so 4.25 shows as 4.3). Clients display the value as given, formatted for the locale. Per recipe averages show at any count, as on the recipe page. Only the header has the floor of 3.

**Counted recipes** (used by both read RPCs): `source = 'community'`, `submitted_by` = the creator, `deleted_at is null`, and, when `p_mocktails_only`, `id in (select id from public.mocktail_safe_recipes)`. Eligibility (AC-3) always uses the unfiltered set, so mocktails mode never turns a page into not found (AC-10).

**Shared client** (`packages/shared/src/creatorPages.ts`, used by both apps, no `any`): `fetchCreatorPage`, `fetchCreatorRecipes`, `fetchMyCreatorPage`, `setCreatorPageHidden`, `fetchLiveCreatorPages`. Each returns the project's explicit result type (ok with data, or an error kind: `not_found`, `network`, `unknown`), with zero rows mapped to `not_found` for `fetchCreatorPage`. Runtime guards parse every row. Also exported: `CREATOR_PUBLIC_ID_PATTERN`, `creatorPagePath(locale, publicId)`, and the status union type.

**Query keys** (TanStack Query, the same on both apps): `['creator', publicId, 'page', mocktailsOnly]`, `['creator', publicId, 'recipes', locale, mocktailsOnly]`, `['creator', 'mine']`. Hiding or showing invalidates `['creator']` and every `['recipe-detail', …]` key (so credits refresh).

**Web surfaces**:
- `apps/web/src/app/[locale]/creators/[publicId]/page.tsx`: server rendered per request with the viewer's cookie session, like the recipe page. It calls `get_creator_page` and the first `fetch_creator_recipes` page unfiltered, calls `notFound()` on zero rows or on a `publicId` that fails the pattern, and passes the data to a client component as initial data. When the client's mocktails store is on, that component fetches the filtered keys instead (AC-10).
- `generateMetadata` in the same file uses the same viewer session and the same detail fetch (React `cache`, as the recipe page does), so a viewer's title, page, and status always agree. `robots: { index: false }` follows only from `is_owner` with a non live `owner_status`. No `unstable_cache` or `use cache` wraps any creator RPC.
- Mocktails first paint: when the mocktails store is already on during the first client render (hydration), the header stats and list render their loading state from that first render, never the server's unfiltered numbers, then show the filtered data.
- `apps/web/src/app/[locale]/creators/[publicId]/opengraph-image.tsx`: `dynamic = "force-dynamic"`. It calls `get_creator_page` with the public anon key and no cookie (a guest, so owner preview and blocks never apply), and returns 404 unless a row comes back with `is_owner = false`.
- `sitemap.ts`: adds an entry per row of `list_live_creator_pages`, with `lastModified` and `hreflang` alternates. The sitemap revalidates at most every hour (`revalidate = 3600`), so a hidden page leaves it within an hour. A stale entry just returns 404.
- The client dedupes the recipe list by `id` across pages (offset paging can repeat a row when a recipe is approved mid browse; accepted, as on Made it).
- Feature folder `apps/web/src/creators/`: header, list, owner banner, share actions, account section, query options.
- The recipe header credit (`apps/web/src/recipes/recipe-detail-header.tsx`) becomes a `Link` when `creator_public_id` is present.
- The account page (`apps/web/src/app/[locale]/account/page.tsx`) renders the Creator page section.

**Mobile surfaces**:
- `apps/mobile/src/app/creator/[publicId].tsx`: stack screen, with the feature folder `apps/mobile/src/creators/`.
- The credit in `apps/mobile/src/recipes/recipe-detail-header.tsx` becomes pressable when `creator_public_id` is present.
- The account screen (`apps/mobile/src/app/account.tsx`) renders the Creator page section.
- Share uses `apps/mobile/src/share/share-link-control.tsx`.
- App links: `packages/shared/src/appLinks.ts` gains `sharedCreatorPathPrefixes(locales)`, and the shared link parser gains a `creator` target. The AASA builder adds one `/<locale>/creators/*` component per supported locale. `app.json` adds the Android `pathPrefix` literals and keeps its iOS associated domains. `+native-intent.tsx` rewrites a creator link to `/creator/{publicId}`. The parser accepts exactly three segments, `[locale, "creators", publicId]`, with `publicId` matching `CREATOR_PUBLIC_ID_PATTERN`. Anything else, a bad id included, opens Home, as a bad recipe link does under spec 0105. Query strings (such as `mocktail=1`) are ignored. This is a native config change, so it ships in a new store build, not an EAS Update.

**Analytics**: `packages/shared/src/creatorAnalytics.ts` exports the three typed event names and property shapes. `creator_page_viewed` fires once per successful page load (not on refetch, not on a not found or error state). `is_owner` comes from the page row, so it is false for guests. `creator_credit_tapped` fires when a linked credit is tapped, with `recipe_id` from the recipe being viewed and `public_id` from its `creator_public_id`. `creator_page_visibility_changed` fires after a successful save.

### Value sourcing

| Action | Value produced or displayed | Source |
|---|---|---|
| Page header | Display name | `user_preferences.display_name` (approved only, per spec 0068); for the owner with none, the localized "Your name isn't approved yet" |
| Page header | Contributor since | `creator_pages.created_at`, formatted month and year in the UI locale (`Intl.DateTimeFormat`) |
| Page header | Recipe count | `count(*)` of counted recipes |
| Page header | Overall rating and rating count | `round(avg(ratings.score)::numeric, 1)` and `count(*)` over ratings on counted recipes; average null when the count is under 3 |
| Page header | Comment count | `count(*)` of comments on counted recipes where `comment_guest_visible(id)` |
| Page | Shown or not found | `creator_page_visibility` (`owner` or `public` shows, `none` is not found) |
| Page | Is owner, owner status | `auth.uid() = creator_pages.user_id`; `creator_page_status` |
| Recipe list | Card fields | the `fetch_collection_recipes` card fields, names through `resolve_locale(p_locale)` |
| Recipe list | Per recipe rating | `round(avg(score)::numeric, 1)` and `count(*)` from `ratings` for that recipe, shown at any count like the recipe page |
| Recipe list | Page size, offset | `FAVORITES_PAGE_SIZE` (shared); offset from the client's loaded row count |
| Mocktail filter | `p_mocktails_only` | the existing mocktails only preference each app already passes to collections |
| Recipe credit | Link target | `fetch_recipe_detail.creator_public_id` |
| Account section | Switch value, status, link | `get_my_creator_page()` |
| Share | URL | `EXPO_PUBLIC_SITE_URL` or `NEXT_PUBLIC_SITE_URL` plus `creatorPagePath(locale, publicId)` |
| Share card | Name, recipe count, rating | `get_creator_page` called as a guest, unfiltered |
| Sitemap | Entries and last modified | `list_live_creator_pages()` |
| JSON-LD | Person name, url, identifier, dateCreated | `display_name`, canonical URL, `public_id`, `contributor_since` |
| Analytics | `recipe_count`, `is_owner` | `get_creator_page` row |

### Key invariants

1. Only `creator_page_status` and `creator_page_visibility` decide whether a page exists. Every surface (page, list, credit link, sitemap, share card) goes through them, so they can never disagree.
2. A page never shows a name that hasn't been screened or approved by an admin: `screened_at` must be set and `display_name` not null. `screened_at` alone never means a name is fine (it isn't cleared when a name is cleared or reset). A flagged backfill name nulls `display_name` (spec 0068), so the page is not found at once and leaves the sitemap at its next revalidation.
3. `public_id` never changes, and no function in this spec returns a user id.
4. Not found looks the same for an unknown id, a hidden page, a page that isn't live, and a blocked viewer.
5. Stats are computed at read time from source rows. No counter columns.
6. The comment count is the same for every viewer (no per viewer filtering).

### Security model

- **Guests and signed in readers**: can read live pages, their recipes, and the sitemap list through the definer RPCs. They see only the approved name, the `publicId`, the date, and aggregates. They never see `hidden`, the status, or the user id.
- **Owner**: can read their own row and status (`get_my_creator_page`), preview their own page in any status, and set `hidden`. Anonymous sessions can't own a page (they can't submit recipes) and get `anonymous_not_allowed` from the write.
- **Admin**: no new powers. Admins moderate through the existing submission, comment, and name tools. A submission block hides the page (AC-12).
- **Blocks**: one direction only. A viewer who blocked the creator can't see the page. The creator blocking a viewer doesn't hide the page from that viewer, because the page holds only public recipes.
- **Abuse**: the read RPCs are public like every other catalog RPC and rely on the same Supabase API limits. They take a pattern checked `publicId`, so random guessing over a 50 bit space reveals nothing.
- No compliance scope beyond what spec 0068 already covers: the only personal data is a screened public name.

### Configuration required

None. No new environment variables, secrets, or provider accounts. The Apple Team ID and Android fingerprints from spec 0105 are reused.

### Critical test scenarios

- Happy path: an author with a screened name and two live recipes (ratings 5, 4, 4) gets a page showing both, newest first, "4.3 from 3 ratings", and the right comment count; the recipe credit links to it on web and mobile. Verifies **AC-1**, **AC-2**, **AC-4**, **AC-13**.
- Gate: the same author with `screened_at` null (an unscreened existing name) gets not found and a plain credit; after an allow verdict sets `screened_at`, the page appears. Verifies **AC-3**, **AC-9**.
- Hide: the owner hides the page; a guest gets a 404 identical to an unknown id; the sitemap drops it; the owner still previews it with the hidden banner and `noindex`; showing it again restores the same URL. Verifies **AC-5**, **AC-6**, **AC-14**.
- Not found equivalence: an unknown id, a hidden page, a blocked viewer, a submission blocked author, and an author whose only recipe is soft deleted all return zero rows from `get_creator_page` and the same 404 page. Verifies **AC-3**, **AC-11**, **AC-12**, **AC-19**.
- Mocktails: with mocktails only on, an author with only alcoholic recipes shows zero counts and the empty state, not a 404, and the unfiltered numbers never flash. Verifies **AC-10**.
- Comments: a pending comment, a flagged comment, a comment on a soft deleted recipe, and a photo only comment with only a pending photo are not counted; an approved text comment is. Verifies **AC-13**.
- Rating floor: 2 ratings show "Not enough ratings yet"; the third shows the average. Verifies **AC-1**.
- Auth: a direct `select` on `creator_pages` as `anon` or `authenticated` fails; `set_creator_page_hidden` from an anonymous session raises `anonymous_not_allowed`, and from a user with no row raises `no_creator_page`. Verifies **AC-19**.
- Id: the trigger creates exactly one row per author across many approvals, the id matches the pattern, and a rename leaves it unchanged. Verifies **AC-8**.
- App links: the guard test fails if the Android `pathPrefix` list or the AASA components miss a `/<locale>/creators/` prefix, and the parser maps a creator URL to `/creator/{publicId}` while leaving `/en/learn/creators/x` alone. Verifies **AC-16**.
- Failure: a failed page load shows the error state with Retry, not the 404; a failed hide reverts the switch. Verifies **AC-18**.

## Build plan

Tracer Bullet: the first slice runs one live page end to end on web (schema, gate, read RPCs, shared client, page, linked credit). Later slices thicken it with owner controls, discovery, mobile, and app links. Each slice adds its strings to all nine locales on the app it touches.

1. **Thin thread on web.** Migration 1: `creator_pages` with grants, `new_creator_public_id`, the creation trigger, the backfill, `screened_at` with the two `create or replace` changes, `creator_page_status`, `creator_page_visibility`, `comment_guest_visible`, `get_creator_page`, `fetch_creator_recipes`, and `fetch_recipe_detail` recreated with `creator_public_id`. A SQL check script in `supabase/tests` (the `recipe_journal_check.sql` pattern) covers the gate, the not found equivalence, the comment rule, and the grants. Then the shared `creatorPages.ts` with guards and tests, the web page with its header, list, Load more, not found, and error states, and the linked credit on the web recipe page. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-8**, **AC-9**, **AC-11**, **AC-12**, **AC-13**, **AC-18**, **AC-19**.
2. **Owner controls on web.** Migration 2: `get_my_creator_page` and `set_creator_page_hidden`. Then the account page section with the switch, status line, and View my page, and the owner preview banner with `noindex`. Satisfies **AC-5**, **AC-6**, **AC-7**, **AC-18**, **AC-19**.
3. **Discovery, share, and mocktails on web.** Migration 3: `list_live_creator_pages`. Then metadata, canonical and `hreflang`, ProfilePage JSON-LD, the sitemap entries, the share card, the share action, the mocktails client filter with its loading rule, and the three analytics events. Satisfies **AC-10**, **AC-14**, **AC-15**, **AC-17**.
4. **Mobile.** The creator screen (header, list, Load more, not found, error, mocktails filter, share), the pressable credit, the account screen section, and the analytics events, shipped as an EAS Update (JS only), checked on the Android emulator. Satisfies **AC-1** to **AC-7**, **AC-10**, **AC-15**, **AC-17**, **AC-18** on mobile.
5. **App links.** `sharedCreatorPathPrefixes`, the AASA components, the `app.json` Android `pathPrefix` literals, the parser's `creator` target and `+native-intent.tsx`, and the extended spec 0105 guard test, then a store build. Satisfies **AC-16**.

## Consequences

**Positive**:
- Contributors get credit in one place, and readers get a path from one good recipe to more of the same person's work.
- One SQL rule decides visibility everywhere, so a hide, a block, or a moderation action takes effect on every surface at once.
- No stored counters means no drift and no backfill when ratings or comments change.
- Indexable pages add a new kind of search landing page built only from screened content.

**Negative / tradeoffs**:
- Today's creators get no page until spec 0068's backfill has screened their names (feature 86's last slice), because their names have no `screened_at` yet. That is the gate working as chosen.
- Every page view runs aggregates over the creator's recipes, ratings, and comments. That is cheap at today's volume (a handful of community recipes) but has no cache. If a creator ever has hundreds of recipes with heavy traffic, measure before adding one.
- `fetch_recipe_detail` is dropped and recreated again, a function many migrations have touched. The recreation must start from the latest definition or it silently reverts earlier changes.
- The web page renders per request (it needs the viewer's session for blocks and owner preview), so it can't be statically cached. It's the same as the recipe page today.
- App links for creators need a new store build, and they amend spec 0105's AC-5 ("only recipe pages are claimed").
- A rating floor of 3 hides the overall number for most new creators for a while.

**Neutral**:
- `publicId` rotation (a "reset my link" action) is not offered. The column allows adding it later.
- The page is per person, not per name, so two creators with the same name get two distinct pages.

## Follow-up

- [x] Amend spec 0105 AC-5 to list `/<locale>/creators/` alongside `/<locale>/recipes/` as a claimed prefix, once slice 5 lands (done 2026-12-29, with AC-4, AC-12, and its `verify.md`).
- [ ] Feature 86's last slice (copy and backfill, spec 0068 task 9) is what lets today's creators qualify. Run it before checking slice 1 live with real authors, or test with a freshly screened account.
- [ ] Spec 0108 (mobile hardcoded strings sweep): the new mobile creator files must pass its guard once it lands.
- [ ] Deferred: a "reset my page link" action that rotates `public_id`, if anyone asks for it.
- [ ] Deferred: a short bio or an avatar on the page, each needing its own screening pipeline (decided out of scope on 2026-12-28).
