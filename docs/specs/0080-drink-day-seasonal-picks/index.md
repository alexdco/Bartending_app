# 0080. Drink of the day and seasonal picks

**Date**: 2026-12-03
**Status**: In Progress

## Summary

The homepage gets two new things right under the hero: a drink of the day that changes at the visitor's local midnight, and one seasonal row (a holiday like Christmas when one is near, otherwise the current season). The daily drink is worked out from the date alone, so there is nothing to schedule or maintain. Collections live in four small database tables seeded by a migration, so you can change dates, tags, or switch one off without an app release. Web also gets crawlable `/seasonal` pages so search engines find fresh, stable content all year.

## Requirements

**User stories**:
- As a returning visitor, I want a different featured drink every day so that the homepage has something new each time I open it.
- As a visitor near a holiday or in a given season, I want drinks that fit the moment so that I can plan what to make.
- As a visitor arriving from search, I want a page for a season or holiday (for example summer drinks, Christmas drinks) so that I can browse the whole set.
- As the operator, I want to change or switch off a collection with one SQL change so that I never need an app release for it.

**Acceptance criteria**:
- **AC-1**: On the web and mobile homepages, a drink of the day card sits directly under the hero. It shows the drink's photo, localized name, the base spirit line the recipe cards already show, and a "Drink of the day" label. Tapping it opens that recipe's page or screen.
- **AC-2**: The daily pick is a pure function of the visitor's local calendar date and mode: every visitor with the same local date and the same mode (normal or mocktails only) sees the same drink. The pool is every live recipe (`deleted_at is null`) with an `image_url` and a `fame_score`. The pick changes when the local date changes; an open page or app picks up the new date when it regains focus or returns to the foreground.
- **AC-3**: While the pool stays the same, no drink repeats until every drink in the pool has been featured once.
- **AC-4**: The server accepts the client's local date only when it is within one day of the server's UTC date (that covers every real time zone). A missing date, or one outside that range, is replaced by the server's UTC date.
- **AC-5**: Directly under the daily card, a seasonal row shows the active collection's localized name and up to 10 of its drinks in an order that changes daily (shuffled by the local date). Today's drink of the day is left out of the row; the 8 drink minimum (AC-6) is counted before that exclusion, so a qualifying row can show 7 drinks. The row's title opens the full collection (the web page from AC-10, the mobile screen from AC-12).
- **AC-6**: The active collection for a date is picked as follows. Candidates are enabled collections that have a window containing the date and at least 8 matching drinks in the current mode. A `holiday` always beats a `season`; between holidays the higher `priority` wins; `slug` order is the final tie break. When no collection qualifies, the row is not rendered.
- **AC-7**: Windows are inclusive of both ends. A recurring window (month and day) may wrap the year end (Dec 26 to Jan 1, Dec 1 to Feb 29) and handles February 29 in non leap years. A dated window applies only between its two dates. Seasons follow the northern hemisphere calendar for every visitor.
- **AC-8**: A drink belongs to a collection when it is live and has any of the collection's tags.
- **AC-9**: Web `/seasonal` is a server rendered, indexable page listing every enabled collection that has at least 8 drinks, each with its localized name and blurb and a link to its page. The collection active on the server's UTC date is marked "In season now".
- **AC-10**: Web `/seasonal/[slug]` is a server rendered, indexable page with the collection's localized name, blurb, and drinks ordered by `fame_score` (highest first), 48 at a time with a "Show more" button. When the collection is not active on the server's UTC date, the page shows an "In season" note with its next (or current) window dates and a link to the active collection. The page has a canonical URL, hreflang alternates, Open Graph metadata, and `ItemList` structured data (JSON-LD, a machine readable list of the recipe URLs). An unknown slug, a disabled collection, or one with fewer than 8 drinks returns the 404 page.
- **AC-11**: The sitemap includes `/seasonal` and every enabled collection page with at least 8 drinks, in every supported locale. Disabled or thin collections are left out.
- **AC-12**: Mobile has a seasonal collection screen, opened from the homepage row's title, showing the full collection by `fame_score` and loading more as the visitor scrolls. Mobile has no index screen.
- **AC-13**: Collection names and blurbs appear in the visitor's locale, falling back to English when a translation is missing. Recipe names are localized as everywhere else. The seed migration carries all 9 locales.
- **AC-14**: Mocktails only mode (spec 0063) is enforced in the database: the daily pool, the collection membership, and the homepage row's 8 drink minimum count only mocktail safe drinks. Whether a seasonal page exists, the index list, "In season now", and the sitemap always use the full catalog count, since the server cannot know the mode. On web, server rendered drink lists on the seasonal pages are hidden before paint in the mode and refetched with the mode flag. A collection page with no mocktail safe drinks shows an empty state instead of the grid.
- **AC-15**: If the drink of the day request or the seasonal row request fails or comes back empty, that piece renders nothing and the rest of the homepage is unaffected (the same pattern as the classics row).
- **AC-16**: Two analytics events are recorded through shared builder functions: `drink_of_the_day_opened` (`recipe_id`) when the daily card is tapped, and `seasonal_collection_opened` (`slug`, `source`: `home_row` or `index`) when a collection is opened, meaning a tap on the homepage row's title (both apps) or on a collection link on the web `/seasonal` index. Taps on drink cards inside the row or page are ordinary recipe opens and send neither event. Both follow the existing consent and mocktails mode rules (never sent where tracking is off).
- **AC-17**: The four collection tables are readable by anyone and writable by no client role (`anon`, `authenticated`); only migrations and the service role write them.
- **AC-18**: Setting a collection's `is_enabled` to false removes it from the homepage row, the index page, and the sitemap, and makes its page return 404, with no deploy. (Server rendered pages reflect it within their one hour revalidation window.)

## Decision

**Chosen option**: Option 2: Database defined collections plus a date seeded daily rotation, served by Postgres functions.

A pure date function picks the daily drink from a shuffled pool, and four small tables (collections, tag links, windows, translations) define the seasonal collections, all read through `stable` Postgres functions (read only database functions) shaped like `classic_recipes`.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `react-native-best-practices` (`callstackincubator/agent-skills`, `.agents/skills/react-native-best-practices/`) · `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

| Table | Columns | Constraints |
|---|---|---|
| `seasonal_collections` | `id uuid` PK default `gen_random_uuid()` · `slug text not null` · `kind text not null` · `priority smallint not null default 0` · `is_enabled boolean not null default true` · `created_at`, `updated_at timestamptz not null default now()` | `slug` unique, matches `^[a-z0-9]+(-[a-z0-9]+)*$`; `kind in ('season','holiday')`; `set_updated_at` trigger |
| `seasonal_collection_tags` | `collection_id uuid not null` FK → `seasonal_collections` on delete cascade · `tag_id uuid not null` FK → `tags` on delete cascade (tag merges and deletes must not fail; a removed tag simply drops out of the collection) | PK (`collection_id`, `tag_id`); index on `tag_id` |
| `seasonal_collection_windows` | `id uuid` PK · `collection_id uuid not null` FK → `seasonal_collections` on delete cascade · `start_month`, `start_day`, `end_month`, `end_day smallint null` · `starts_on`, `ends_on date null` | check: exactly one shape, either all four month/day columns set (months 1 to 12, days 1 to 31) and both dates null, or both dates set with `starts_on <= ends_on` and the month/day columns null; index on `collection_id` |
| `seasonal_collection_translations` | `collection_id uuid not null` FK → `seasonal_collections` on delete cascade · `locale text not null` FK → `supported_locales(code)` · `name text not null` · `description text not null` | PK (`collection_id`, `locale`); `name` 1 to 80 chars, `description` 1 to 300 chars |

Relationships: a collection has many windows (1:N), many tags through the join (N:M), and one translation per locale (1:N). The drink of the day has no table.

**Seed data** (one migration; tags matched by `normalized_name`; a tag that does not exist is skipped, not an error):

| slug | kind | priority | tags (any match) | windows |
|---|---|---|---|---|
| `spring` | season | 0 | Spring | Mar 1 to May 31 |
| `summer` | season | 0 | Summer, Summer Cocktail, Summer Party, Summer BBQ, Pool Party, Beach Party, Beach | Jun 1 to Aug 31 |
| `fall` | season | 0 | Fall, Autumn, Fall Cocktail, Fall Gathering, Autumn Gathering, Fall Brunch, Oktoberfest | Sep 1 to Nov 30 |
| `winter` | season | 0 | Winter, Warming, Warm, Warm Cocktail, Winter Gathering, Winter Cocktail, Hot Cocktail, Hot Gin Drink | Dec 1 to Feb 29 |
| `new-years-eve` | holiday | 10 | New Year's Eve, New Year's Day | Dec 26 to Jan 1 |
| `valentines-day` | holiday | 10 | Valentine's Day | Feb 1 to Feb 14 |
| `st-patricks-day` | holiday | 20 | St. Patrick's Day | Mar 3 to Mar 17 |
| `easter` | holiday | 10 | Easter, Easter Brunch | 2027-03-14 to 2027-03-28 · 2028-04-02 to 2028-04-16 · 2029-03-18 to 2029-04-01 |
| `cinco-de-mayo` | holiday | 20 | Cinco de Mayo | Apr 21 to May 5 |
| `mothers-day` | holiday | 10 | Mother's Day | 2027-04-25 to 2027-05-09 · 2028-04-30 to 2028-05-14 · 2029-04-29 to 2029-05-13 |
| `memorial-day` | holiday | 10 | Memorial Day | 2027-05-17 to 2027-05-31 · 2028-05-15 to 2028-05-29 · 2029-05-14 to 2029-05-28 |
| `fathers-day` | holiday | 20 | Father's Day | 2027-06-06 to 2027-06-20 · 2028-06-04 to 2028-06-18 · 2029-06-03 to 2029-06-17 |
| `fourth-of-july` | holiday | 10 | Fourth of July | Jun 20 to Jul 4 |
| `labor-day` | holiday | 10 | Labor Day | 2027-08-23 to 2027-09-06 · 2028-08-21 to 2028-09-04 · 2029-08-20 to 2029-09-03 |
| `halloween` | holiday | 10 | Halloween | Oct 17 to Oct 31 |
| `thanksgiving` | holiday | 10 | Thanksgiving, Thanksgiving Brunch | 2027-11-11 to 2027-11-25 · 2028-11-09 to 2028-11-23 · 2029-11-08 to 2029-11-22 |
| `christmas` | holiday | 10 | Christmas, Christmas Eve, Christmas Brunch, Holiday Party, Holiday Cocktail, Holiday Gathering, Holiday Brunch, Holiday | Dec 1 to Dec 25 |

Holiday windows run from 14 days before through the day itself. Priority 20 goes to the earlier holiday in each pair that can overlap (St. Patrick's over Easter, Cinco de Mayo over Mother's Day, Father's Day over Fourth of July), so each holiday keeps its own day. Thin holidays (St. Patrick's Day 4 drinks, Cinco de Mayo 6 today) are seeded but stay hidden by the 8 drink minimum until tagging catches up. Every collection gets a translation row for all 9 locales: a short name (for example "Winter warmers") and a one or two sentence blurb.

**API surface** (Postgres functions called through `client.rpc`; all `language sql stable security definer`, `set search_path = ''` (see Security model), `execute` revoked from `public` and granted to `anon`, `authenticated`, `service_role`; `locale` resolved with `resolve_locale` and recipe names through `recipe_translations` exactly like `classic_recipes`; `mocktails_only` filters through `mocktail_safe_recipes` before any limit or count):

| Function | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|
| `drink_of_the_day` | `local_date date` (opt), `locale text` (default `'en'`), `mocktails_only boolean` (default false) | 0 or 1 row: `id`, `name`, `image_url`, `alcoholic_status`, `base_name` | public | empty pool returns no row; a bad date is clamped, never an error |
| `active_seasonal_collection` | `local_date date` (opt), `locale`, `mocktails_only`, `page_limit int` (default 10, clamped 1 to 20) | 0 to 10 rows, each with `collection_slug`, `collection_kind`, `collection_name`, `collection_description`, plus `id`, `name`, `image_url`, `alcoholic_status`, `base_name` | public | no qualifying collection returns no rows |
| `seasonal_collections_list` | `locale`, `on_date date` (opt) | rows: `slug`, `kind`, `name`, `description`, `drink_count int`, `is_active boolean`, `window_starts_on date`, `window_ends_on date` (the current or next window, null when none is left) | public | none; only enabled collections with `drink_count >= 8` (full catalog count) |
| `seasonal_collection_recipes` | `collection_slug text` (req), `locale`, `mocktails_only`, `page_limit int` (default 48, clamped 1 to 100), `page_offset int` (default 0, min 0) | rows: `collection_name`, `collection_description`, `id`, `name`, `image_url`, `alcoholic_status`, `base_name`, `total_count int`; ordered `fame_score desc nulls last`, localized name, `id` (stable paging); no photo filter (cards already handle a missing image) | public | unknown, disabled, or thin slug returns no rows. Whether a page exists is decided by `seasonal_collections_list` (full catalog count), never by this function, so in mocktails only mode a real collection with no safe drinks returns zero rows and the page shows the empty state, not a 404 |

Shared functions in `packages/shared/src/seasonal.ts` wrap these with the same error handling and `RecipeSearchResult` mapping as `fetchClassicRecipes` (they throw the Supabase error so TanStack Query sees a failed query, matching the other homepage rows): `fetchDrinkOfTheDay`, `fetchActiveSeasonalCollection`, `fetchSeasonalCollections`, `fetchSeasonalCollectionRecipes`, plus the pure helpers `toLocalIsoDate(date: Date): string` and `formatSeasonalWindow(startsOn, endsOn, locale)`.

Internal helpers (not granted to `anon` or `authenticated`; the database checks call them directly with fixed dates, because the public functions clamp any date far from today):
- `seasonal_clamp_date(local_date date) returns date`: returns `local_date` when `abs(local_date - (now() at time zone 'utc')::date) <= 1`, else the UTC date; null becomes the UTC date.
- `seasonal_pick_for_date(on_date date, mocktails_only boolean) returns uuid`: the daily pick, no clamp.
- `seasonal_winner_for_date(on_date date, mocktails_only boolean) returns uuid`: the AC-6 winning collection, no clamp.

The public functions clamp first, then call these, so `drink_of_the_day` and the exclusion in `active_seasonal_collection` share one implementation and one clamped date.

Selection details (internal, decided here):
- **Daily pool**: `deleted_at is null and image_url is not null and image_url <> '' and fame_score is not null`, plus the mocktail filter. One CTE or helper, used everywhere.
- **Daily pick**: `day_number = on_date - date '2026-01-01'`, `n` = pool size (return null when `n = 0`, never divide), `cycle = floor(day_number::numeric / n)`, `position = mod(mod(day_number, n) + n, n)` (never negative, even for fixture dates before 2026). Order the pool by `md5(id::text || ':' || cycle::text), id` and take the row at `position`. A new cycle reshuffles, so the order differs every lap.
- **`is_active`** in `seasonal_collections_list` is true for exactly one collection, the AC-6 winner on `on_date` (full catalog count), so "In season now" appears once.
- **Window match**: a recurring window matches when `(month, day)` of the date falls between start and end as tuples, or, when start is after end (a wrap), when it is on or after start or on or before end. Comparing tuples makes Feb 29 as an end day cover Feb 28 in non leap years.
- **Window display**: `window_starts_on` / `window_ends_on` are the window containing `on_date` if there is one, else the next one to start. Among several candidates, take the one with the earliest end on or after `on_date`. Recurring windows become concrete dates in the right year (on Jan 1, the Dec 26 to Jan 1 window started the previous year); a Feb 29 end in a non leap year becomes Feb 28. Dated windows use their own dates. Both null when no window is left.
- **Translations**: two left joins, the resolved locale and `en`, then `coalesce(t.name, en.name)` and `coalesce(t.description, en.description)`. `formatSeasonalWindow` renders them with `Intl.DateTimeFormat` in the visitor's locale (month and day only).
- **Homepage row order**: `md5(id::text || ':' || local_date::text)`, so each day shows a different 10.

Web routes: `apps/web/src/app/[locale]/seasonal/page.tsx` and `seasonal/[slug]/page.tsx`, `export const revalidate = 3600`, read with `supabasePublic`, metadata through `buildOpenGraph`, `localizedPath`, `hreflangAlternates` (spec 0011 pattern). Server rendered grids wrap in `data-mocktails="hide"` and a client component refetches with `mocktailsOnly` (the popular by region pattern, spec 0063 AC-14). Mobile route: `apps/mobile/src/app/seasonal/[slug].tsx`. Homepage pieces: `drink-of-the-day-card.tsx` and `seasonal-carousel.tsx` in each app's `homepage/` folder, hooks added to each `use-homepage-data.ts` with query keys `["home", "drinkOfTheDay", localDate, locale, { mocktailsOnly }]` and `["home", "seasonal", localDate, locale, { mocktailsOnly }]`. `localDate` starts as `null` and is set on mount (never during server render, which avoids a hydration mismatch), then updated on window focus (web) and app foreground (mobile). Both queries use `enabled: localDate !== null` and `staleTime: Infinity` (the result depends only on the key), and render nothing until then. The date is the device's local date, not a profile setting. The mobile collection screen takes `slug` as its route param, reads its header from `collection_name`, and shows the not found state when a deep linked slug returns no rows outside mocktails mode. UI strings ("Drink of the day", "In season now", "In season {range}", "See all", "Show more", the empty state) go in the existing message files for both apps, all 9 locales.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Daily card | visitor's local date | `toLocalIsoDate(new Date())` on the device, sent as `local_date`; recomputed on window focus (web) and app foreground (mobile) |
| Daily card | the pick | derived: pool (`recipes.image_url`, `fame_score`, `deleted_at`, `mocktail_safe_recipes`) and the formula above |
| Daily card | name, photo, base spirit | `recipe_translations.name` with `recipes.name` fallback, `recipes.image_url`, `base_name` (as `classic_recipes`) |
| Daily card | "Drink of the day" label | app message files |
| Seasonal row | which collection | derived: windows, `kind`, `priority`, `slug`, `is_enabled`, tag membership count, `local_date` (AC-6) |
| Seasonal row | collection name, blurb | `seasonal_collection_translations` for the resolved locale, else `en` |
| Seasonal row | today's drink to exclude | derived: `drink_of_the_day` called inside `active_seasonal_collection` with the same inputs |
| Seasonal pages | "In season now" / off season note | `is_active` from `seasonal_collections_list` on the server's UTC date (`on_date` omitted) |
| Seasonal pages | window dates shown | `window_starts_on`, `window_ends_on` formatted by `formatSeasonalWindow` |
| Seasonal pages | locale | the `[locale]` route segment via `getLocale()` |
| Collection page | total for "Show more" | `total_count` from `seasonal_collection_recipes` |
| Sitemap | collection slugs | `seasonal_collections_list` |
| Analytics | `recipe_id`, `slug`, `source` | the tapped card's recipe id; the collection slug; `home_row` from the homepage row, `index` from the `/seasonal` page |
| Mocktails filter | the mode | the existing device only `mocktailsOnly` state (spec 0063) on clients; on web server pages, not known, so hide and refetch |

**Key invariants**:
- The daily pick depends only on `(local_date after clamping, mocktails_only)`; locale changes the name shown, never the drink.
- A collection is shown only if it has at least 8 matching drinks in the current mode; the threshold lives in the functions as a constant, not in a column.
- Every collection has an `en` translation row (checked by the database checks test).
- Every window row has exactly one shape (table check constraint).
- `drink_of_the_day` never returns a soft deleted recipe or one without a photo.
- The seasonal row never contains today's drink of the day.

**Security model**: Public catalog data, no personal data, no compliance scope. RLS is enabled on all four tables with a `select` policy for `anon` and `authenticated` (`using (true)`); the migration runs `revoke all` on each table from `anon` and `authenticated` and then `grant select`, so a client write fails with a permission error (not just an RLS violation), which AC-17's check expects. The three internal helpers have `execute` revoked from `public`, `anon`, and `authenticated` and granted to `service_role` only (so nobody can call the unclamped pick for future dates). The four public functions are therefore `security definer` with `set search_path = ''`, owned by `postgres`. That is safe because they read only public catalog tables and take no caller identity. The date clamp (AC-4) stops anyone pulling future picks in bulk beyond tomorrow. No rate limiting beyond Supabase's defaults: every function is a cheap read bounded by its clamped limits.

**Critical test scenarios**:
(Fixed date cases call the unclamped helpers `seasonal_pick_for_date` and `seasonal_winner_for_date`; the clamp is tested through the public functions with dates relative to today.)
- Happy path: with a fixed fixture catalog, `seasonal_pick_for_date('2026-12-03')` returns the same drink on repeat calls and a different one on `'2026-12-04'`; the homepage shows the card and the Christmas row on Dec 3, verifies **AC-1**, **AC-2**, **AC-5**.
- No repeats: over `n` consecutive dates the picks are `n` distinct drinks, verifies **AC-3**.
- Date clamp: `local_date` five days ahead returns the same drink as omitting it, verifies **AC-4**.
- Selection: on 2027-03-15 with both St. Patrick's (given 8 or more drinks) and Easter qualifying, St. Patrick's wins; with St. Patrick's under 8 drinks, Easter wins; on Dec 28 New Year's Eve beats Winter; on Jan 1 the wrap window still matches; on 2027-02-28 Winter's Feb 29 end still matches, verifies **AC-6**, **AC-7**.
- Membership and exclusion: a drink with two of a collection's tags appears once; a soft deleted tagged drink never appears; today's daily drink is not in the row, verifies **AC-5**, **AC-8**.
- Pages: `/seasonal/christmas` renders server side with JSON-LD and canonical; `/seasonal/st-patricks-day` (4 drinks) returns 404; a disabled collection returns 404 and leaves the sitemap, verifies **AC-9**, **AC-10**, **AC-11**, **AC-18**.
- Mocktails: in the mode the pool and counts only include mocktail safe drinks, the server grid is hidden before paint, verifies **AC-14**.
- Failure: the seasonal request rejecting leaves the daily card and other rows rendered, verifies **AC-15**.
- Permission: an `anon` or `authenticated` insert into `seasonal_collections` fails with a permission error, verifies **AC-17**.

## Build plan

Tracer Bullet: the first slice is the daily card end to end on both apps with no new tables, proving the date to RPC to card path; each later slice thickens one segment.

1. **Thin thread, drink of the day**: migration with `drink_of_the_day` only; `toLocalIsoDate` and `fetchDrinkOfTheDay` in `packages/shared/src/seasonal.ts` with unit tests; the daily card under the hero in both apps with focus and foreground refresh; UI strings in all locales. Database checks for the pick, no repeats, and the clamp. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-15**.
2. **Collections schema and seed**: migration for the four tables, RLS, grants, the seed rows above, and translation rows for all 9 locales (drafted by the builder and reviewed by you before the migration runs; you apply it in the SQL editor). Database checks for the window shape constraint, the `en` row invariant, and the write denial. Satisfies **AC-7**, **AC-8**, **AC-13**, **AC-17**.
3. **Seasonal row on the homepage**: `active_seasonal_collection` with selection, threshold, exclusion, and daily shuffle; `fetchActiveSeasonalCollection`; the carousel in both apps under the daily card, title linking to the collection. Database checks for the selection cases. Satisfies **AC-5**, **AC-6**, **AC-14**, **AC-15**.
4. **Web seasonal pages**: `seasonal_collections_list` and `seasonal_collection_recipes`; `formatSeasonalWindow`; `/seasonal` and `/seasonal/[slug]` with metadata, JSON-LD, the off season note, Show more, the mocktails hide and refetch, the empty state, and 404 handling; sitemap entries. Satisfies **AC-9**, **AC-10**, **AC-11**, **AC-14**, **AC-18**.
5. **Mobile collection screen**: `seasonal/[slug]` screen with paged loading and the empty state, opened from the homepage row. Satisfies **AC-12**, **AC-14**.
6. **Analytics**: `buildDrinkOfTheDayOpenedEvent` and `buildSeasonalCollectionOpenedEvent` in shared analytics with tests, wired on both apps. Satisfies **AC-16**.
7. **Parity and mode check**: guest and signed in, web and mobile, normal and mocktails only, all show the same pick and row for the same date. Satisfies **AC-2**, **AC-14**, **AC-18**.

## Consequences

**Positive**:
- No scheduling, cron, or editorial work for the daily pick; it cannot "run out" or go blank while the pool has drinks.
- Collections change with one SQL update, no web deploy and no mobile release.
- Up to 18 stable, server rendered URLs per locale (the index plus one page per qualifying collection), in all 9 locales, give search engines evergreen seasonal content.

**Negative / tradeoffs**:
- Visitors in far apart time zones briefly see different daily drinks; the date sent by the client is trusted within one day.
- When the pool changes at all (a drink gains a photo, one is deleted), both `cycle` and `position` shift, so the day's pick can change abruptly and a drink can repeat or be skipped. "Every visitor sees the same drink" holds while the pool is stable.
- "About 15 months between repeats" is an average: because each cycle reshuffles, a drink at the end of one cycle can come up early in the next.
- The web pages mark "In season now" by the server's UTC date, while the homepage row uses the visitor's local date, so on a boundary day they can briefly disagree.
- A holiday's 14 day run up can be cut short by the higher priority holiday before it (Easter 2027 shows from Mar 18, Mother's Day 2028 from May 6); each holiday still owns its own day.
- Dated windows for movable holidays run out after 2029; someone must seed later years (see Follow-up). Recurring windows never run out.
- Seasons are wrong for southern hemisphere visitors (Brazil sees "Winter warmers" in December).
- In mocktails only mode the daily pool is only about 39 drinks today, so it repeats roughly every five or six weeks, and most collections fall under the 8 drink minimum, so the seasonal row is often hidden.
- Server rendered pages may show a disabled collection, or a stale "In season now" badge, for up to an hour after a change.

**Neutral**:
- Four new tables, four new database functions, two new web routes, one new mobile route, two new analytics events.
- Collection text lives in the database while UI strings stay in message files; translators touch both.

## Follow-up

- [ ] Seed dated windows for 2030 onward for Easter, Mother's Day, Memorial Day, Father's Day, Labor Day, and Thanksgiving before the end of 2029.
- [ ] Tag more drinks for St. Patrick's Day and Cinco de Mayo so they cross the 8 drink minimum; they switch on with no code change.
- [ ] Consider an admin screen for collections if editing by SQL becomes a chore (it was deliberately left out).
- [ ] Consider giving the daily card its own Open Graph share image if sharing the daily drink becomes a goal.
