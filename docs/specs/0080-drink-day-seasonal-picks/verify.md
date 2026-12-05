# Verify: drink of the day and seasonal picks · spec 0080 · updated 2026-12-04
_Steps derived from spec 0080 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Already confirmed during `/develop` (2026-12-04) on the dev server and the live database: the steps marked **(done in build)**. Run them again if the code changed since. Analytics (AC-16) and parity (task 7) landed the same day; the device side checks for both are below.

## UI / manual: homepage (tasks 1 and 3)
- [x] Open `/en` on web → a "Drink of the day" card sits directly under the hero with photo, name, and base spirit line; tap it → the recipe page opens → AC-1
- [ ] Same on the mobile home screen; tap the card → the recipe screen opens → AC-1
- [ ] Web and mobile on the same local date, same mode → the same daily drink → AC-2
- [ ] Set the device clock to tomorrow, refocus the tab (web) or foreground the app (mobile) → the daily drink changes → AC-2
- [x] Under the daily card, a seasonal row shows "Christmas drinks" (in December) with up to 10 drinks, none of them today's daily drink → AC-5, AC-6
- [ ] Tap the row's title on web → `/en/seasonal/christmas` opens; on mobile → the collection screen opens → AC-5, AC-12
- [x] Block the `active_seasonal_collection` request in dev tools → the row disappears, the daily card and other rows still render → AC-15

## UI / manual: web seasonal pages (task 4)
- [x] `/en/seasonal` → 15 collections, Christmas first with an "In season now" badge, the rest with "In season {dates}" in month and day only (for example "Dec 1 – Feb 28") **(done in build)** → AC-9
- [x] View source of `/en/seasonal/christmas` → canonical, hreflang alternates, Open Graph title, and an `ItemList` JSON-LD with 48 recipe URLs **(done in build)** → AC-10
- [x] `/en/seasonal/christmas` → 48 drinks by fame, "Show more" loads the next page with no repeats until all 84 show → AC-10
- [x] `/en/seasonal/summer` → the "In season Jun 1 – Aug 31" note and an "In season now: Christmas drinks" link **(done in build)** → AC-10
- [x] `/en/seasonal/st-patricks-day` (thin) and `/en/seasonal/no-such-slug` → the 404 page **(done in build: both 404)** → AC-10
- [x] `/sitemap.xml` → `/seasonal` plus 15 collection pages in every locale, no St. Patrick's Day **(done in build: 144 entries)** → AC-11
- [x] Turn on mocktails only mode, open `/en/seasonal/christmas` → the full grid never flashes, and the empty state shows (Christmas has 0 safe drinks today) → AC-14
- [ ] In mocktails only mode, open a collection that has safe drinks → only those drinks, refetched with the mode flag → AC-14
- [ ] Switch a collection off in SQL (`update seasonal_collections set is_enabled = false where slug = 'halloween'`) → within an hour it leaves `/seasonal` and the sitemap and its page returns 404; switch it back on → AC-18

## UI / manual: mobile collection screen (task 5)
- [ ] From the homepage row's title → the collection screen shows the collection name and blurb as its header and a two column grid → AC-12
- [ ] Scroll to the bottom → the next 48 drinks load, with a spinner while loading → AC-12
- [ ] Deep link to `seasonal/no-such-slug` → "Collection not found" → AC-12
- [ ] In mocktails only mode, open Christmas → the empty state, not "not found" → AC-14

## Analytics (task 6)
With consent accepted, open the PostHog live events view (or the browser network tab, filtered on the PostHog host).
- [x] Web: tap the daily card → one `drink_of_the_day_opened` with `recipe_id` of that drink → AC-16
- [x] Web: click the seasonal row's title → one `seasonal_collection_opened` with `slug: christmas`, `source: home_row` → AC-16
- [x] Web: on `/en/seasonal`, click a collection → one `seasonal_collection_opened` with that `slug`, `source: index` → AC-16
- [x] Web: tap a drink card inside the seasonal row or on a collection page → neither event is sent → AC-16
- [ ] Mobile: tap the daily card, then the seasonal row title → the same two events with the same properties → AC-16
- [ ] Decline consent (or enter mocktails only mode) and repeat the taps → no request to the PostHog host → AC-16

## Parity (task 7)
Confirmed in build (2026-12-04) at the code and database level: both apps send identical arguments and query keys to the same shared fetchers. None of the four seasonal functions reads the caller (`auth.uid`), so guests and signed in users get the same result. On the live database for 2026-12-04, the pick is Sweet Tooth (repeatable), Chocolate Drink in mocktails mode, and Brigadier on 2026-12-05; the row is Christmas with 12 drinks, and none in mocktails mode.
- [ ] Web and mobile side by side on the same date, as a guest → same daily drink and same seasonal row → AC-2
- [ ] Sign in on one of them → still the same drink and row → AC-2
- [ ] Both in mocktails only mode → the same mocktail pick on both, and no seasonal row (Christmas has no safe drinks) → AC-2, AC-14

## Value sources (vary the input, check the output)
- [ ] Locale: open `/fr/seasonal/christmas` and the French mobile app → French collection name and blurb; delete a translation row inside a transaction → falls back to English **(done in build: database check)** → AC-13
- [x] Local date: put the device in a time zone where it is already tomorrow → the homepage daily drink and row follow the device date, while `/seasonal` "In season now" follows the server's UTC date → AC-2, AC-9
- [x] Clamp: call `drink_of_the_day` with a date 5 days ahead → same drink as with no date → AC-4
- [x] Window dates: on Jan 1 the New Year's Eve window shows Dec 26 – Jan 1 (started the previous year) **(done in build: database check)** → AC-10
- [x] Total for "Show more": `total_count` equals the index `drink_count` for Christmas (84) **(done in build: database check)** → AC-10
- [x] Mode: the same collection in normal and mocktails mode gives different totals; the index list and sitemap do not change → AC-14

## Commands
- [ ] Paste `supabase/tests/seasonal_collection_pages_check.sql` into the SQL editor → every line PASS **(done in build: 26 of 26)** → AC-9, AC-10, AC-13, AC-14, AC-18
- [ ] Paste `supabase/tests/active_seasonal_collection_check.sql` into the SQL editor → every line PASS → AC-5, AC-6, AC-7, AC-8, AC-14
- [x] `pnpm vitest run packages/shared/src/seasonal.test.ts apps/web/src/seasonal` → all pass → AC-2, AC-10, AC-14, AC-15
- [x] `pnpm vitest run packages/shared/src/seasonalAnalytics.test.ts` → all pass **(done in build)** → AC-16
- [x] `pnpm typecheck` and `pnpm lint` → clean

## Acceptance-criteria coverage
- AC-1, AC-2, AC-3, AC-4: homepage steps 1 to 4, clamp and local date sources (AC-3 by the task 1 database check)
- AC-5, AC-6, AC-7, AC-8: homepage steps 5 and 6, the task 3 database check
- AC-9, AC-10, AC-11: web pages steps, the task 4 database check
- AC-12: mobile screen steps
- AC-13: locale source step
- AC-14: mocktails steps on web and mobile, mode source step
- AC-15: homepage step 7
- AC-16: analytics steps, the builder tests
- AC-17: task 2 database check (write denial)
- AC-18: the switch off step, the task 4 database check
