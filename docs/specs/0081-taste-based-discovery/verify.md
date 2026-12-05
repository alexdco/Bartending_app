# Verify: Taste based discovery · spec 0081 · updated 2026-12-04
_Steps derived from spec 0081 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Milestone 1: thin thread on web (build plan tasks 1 and 2)

### UI / manual
- [ ] As a guest with no profile, open `/en/taste-profile` → a skeleton shows briefly, then the quiz with eight tastes in this order: Sweet, Sour, Bitter, Strong, Fruity, Refreshing, Creamy, Spicy; each has a one line description, five steps, and starts at Neutral → AC-1
- [ ] On the quiz, tab into a taste and press the arrow keys → the selection moves within that taste; a screen reader announces a radio group named after the taste and each step as, for example, "Bitter, Strongly dislike" → AC-2
- [ ] Block the `user_taste_profile` request in devtools (or go offline) and reload `/en/taste-profile` → an error with Retry shows, never the quiz; Retry back online loads the page → AC-3
- [ ] On the quiz, set Sour to Strongly like and Sweet to Strongly dislike, then leave the page without pressing Save → no row is saved (search still has no For you option) → AC-3
- [ ] Go back, set the same values, press "Save my tastes" → the page shows the saved confirmation with links to search (For you) and the homepage, and the editor replaces the quiz with no Save button → AC-3, AC-4
- [ ] In the editor, change Bitter → the control moves at once; about 800 ms later one upsert goes out (network tab); one burst of taps sends one save → AC-4
- [ ] Go offline, change a taste → it rolls back to the saved value and an inline error with Retry shows; go online and press Retry → it saves → AC-4
- [ ] Press Reset, cancel the confirm → nothing changes; press Reset and confirm → the row is deleted and the page shows the first take quiz again → AC-5
- [ ] Sign up from a guest who has a profile (anonymous upgrade) → the taste profile page still shows the same values → AC-6
- [ ] With no profile, open the homepage → the "Tell us what you like" card shows with Take the quiz and ×; press × → it hides at once, and stays hidden after a reload (localStorage `tasteQuizCardDismissed = "true"`) → AC-7
- [ ] With a profile, open the homepage → no card; Reset the profile in a device where the card was never dismissed → the card shows again → AC-5, AC-7
- [ ] Throttle the network and load the homepage → the card never flashes while the profile query is loading → AC-7
- [ ] Open the account menu as a guest and as a signed in user, desktop dropdown and mobile drawer → each has "Taste profile", which opens `/[locale]/taste-profile` → AC-8
- [ ] View source of `/en/taste-profile` → `noindex`; `/robots.txt` disallows `/taste-profile` in every locale; it is not in `/sitemap.xml` → AC-8
- [ ] With no profile, open `/en/search` → only Popular and A to Z are visible, and the control has the same width it has with a profile (no layout shift) → AC-10
- [ ] Save a profile, open `/en/search` in a fresh tab → the first paint matches the server (Popular), then the URL gains `sort=for_you` via replace (no new history entry) → AC-10
- [ ] With a profile, pick Popular, leave search, come back in the same tab → it stays on Popular → AC-10
- [ ] While For you is active, the note "Sorted by your taste profile · Edit" shows above the results, and Edit opens the taste profile page → AC-11
- [ ] On For you, Reset the profile in another tab, come back → the sort falls back to Popular → AC-10
- [ ] With sour +2 and sweet −2, For you with an empty query lists sour drinks before sweet ones; search "margarita" keeps the exact name match first → AC-10
- [ ] Change a taste in the editor, then open search on For you → the order reflects the new value without a manual refresh (the list query key carries the profile's `updated_at`) → AC-21
- [ ] Switch the site to `es` and open the taste profile page, card, and search note → every string is translated, no missing key warnings in the console → AC-23

### Commands
- [ ] Paste `supabase/tests/taste_profile_check.sql` in the Supabase SQL editor → every line reads PASS (core tags map to themselves, no profile means For you equals Popular for users and anon, Popular and A to Z are unchanged by a profile, counts are equal, pages don't overlap, owner only RLS, check constraint, cascade) → AC-1, AC-5, AC-6, AC-10, AC-15, AC-16, AC-19
- [ ] `pnpm --filter @bartendingapp/shared typecheck && pnpm --filter web typecheck && pnpm --filter mobile typecheck` → no errors
- [ ] `npx vitest run packages/shared apps/web` → all pass (taste profile module, three search sorts, message parity, placeholder list, route metadata)

### Value sourcing
- [ ] The caller's taste values: call `search_recipes('', null, 20, 0, 'en', 'for_you')` as user A (with a profile) and as user B (no profile) → A's order follows A's tastes, B's equals Popular; there is no user id or taste parameter anywhere in the call → value sourced from `user_taste_profile` via `my_taste_weights`
- [ ] A recipe's taste axes: tag a test recipe only with `sour` → it scores 1 for a sour +2 profile; a recipe tagged only with an unmapped tag (vanilla) has no score row → `recipe_taste_axes` over `tags.taste_axis`
- [ ] Mocktails: with Strong +2 and mocktails only on, For you order does not move when Strong changes → the function's `mocktails_only` parameter drops `boozy`
- [ ] Whether a profile exists (search default, sort option, card): with the profile request failing, search stays on Popular with no For you option, and the card does not show → the `['taste-profile', userId]` query, never guessed while loading or failed
- [ ] The tab's stored choice: pick A to Z, open search without a sort param in the same tab → A to Z; in a new tab → the profile default → spec 0061 sessionStorage `search.sort`
- [ ] Web first render: with a profile, the HTML served for `/en/search` is the Popular list (the server has no session) → the URL param or Popular
- [ ] `tasteKey`: the For you search query key holds the profile's `updated_at`, and Popular and A to Z hold `"none"` (TanStack devtools) → profile `updated_at` or `"none"`
- [ ] Dismissed flag: clear localStorage → the card returns (with no profile) → device storage `tasteQuizCardDismissed`

### Acceptance criteria coverage (milestone 1)
- AC-1: quiz order and steps, the check SQL value of 3 rejected · AC-2: keyboard and screen reader step · AC-3: skeleton, error, leave without save, first save · AC-4: debounce, rollback, Retry · AC-5: Reset steps · AC-6: anonymous upgrade, check SQL RLS and cascade · AC-7: card steps · AC-8: menu links, noindex, robots · AC-10: default precedence, stored Popular, fallback, order · AC-11: note · AC-15, AC-16: check SQL · AC-21: refetch after edit, query keys · AC-23: es strings (full pass in task 9)
- Later milestones add AC-9 (UI), AC-12 to AC-14, AC-17 to AC-20, AC-22, and mobile.

## Milestone 2: catalog and ranking (build plan tasks 3 and 4)

### Commands
- [ ] Paste `supabase/tests/taste_profile_check.sql` into the SQL editor → every line PASS, including "AC-19 named synonyms map" and "AC-19 vanilla, smoky, smooth stay unmapped" → AC-19
- [ ] Paste `supabase/tests/taste_discovery_check.sql` into the SQL editor → every line PASS: no profile parity for both functions (18 and 12 calls), score = overlap + 0.5 x taste, nothing dropped, missing count grouping, cold start, mocktails boozy → AC-9, AC-12, AC-13, AC-15, AC-16

### UI / manual
- [ ] As a guest with no profile and a few pantry items, note the homepage "For you" row and the first page of pantry drink ideas; take the quiz with Sour Strongly like and Sweet Strongly dislike → back on those pages (no reload) both lists refetch, sour drinks move up and sweet ones sink → AC-12, AC-13, AC-21
- [ ] Reset the profile → both lists return to the order noted before the quiz → AC-15, AC-21
- [ ] As a fresh guest with an empty pantry and no history, save only Fruity Strongly like → the homepage row shows fruity drinks, not the A to Z list (Abbey..., Absolut...) → AC-12
- [ ] On pantry drink ideas with a profile, scroll the whole list → "can make now" drinks come first, then missing 1, then missing 2; the total number of drinks equals the count with no profile → AC-13, AC-16
- [ ] On a recipe page, "You may also like" refetches after a taste edit (TanStack devtools: the key's `tasteKey` changes to the new `updated_at`) → AC-21
- [ ] Throttle the network, load the homepage with a profile → the recommendations row fetches once, after the profile query, never once untuned and again tuned → AC-21

### Value sourcing (milestone 2)
- [ ] A recipe's taste axes: a drink tagged `tart` but not `sour` (check `recipe_taste_axes`) rises for a Sour Strongly like profile → `tags.taste_axis` from the reviewed seed
- [ ] Pantry "has a profile": with Strong Strongly like as the only non neutral taste and mocktails only on, drink ideas order equals the no profile order → `my_taste_weights(mocktails_only)` drops `boozy`
- [ ] Missing count: a drink missing only a staple (ice, water) counts as missing 0 and sits with "can make now" → the existing `missing_count` excludes staples

### Acceptance criteria coverage (milestone 2)
- AC-9: mocktails boozy check SQL and value sourcing step · AC-12: check SQL formula and cold start, homepage steps · AC-13: check SQL grouping, drink ideas steps · AC-15: check SQL parity, reset step · AC-16: check SQL counts, drink idea total step · AC-19: check SQL synonym lines, tart step · AC-21: refetch and single fetch steps

## Milestone 3: Similar drinks and the AI taste line (build plan tasks 5 and 6)

### Commands
- [ ] Apply `supabase/migrations/20261204150000_similar_recipes.sql` in the SQL editor, then paste `supabase/tests/similar_recipes_check.sql` → every line reads PASS (order equals the reference formula in 40 calls, up to 6, clamp 1..12, no session works, unknown id gives no rows, mocktails only safe, localized names) → AC-17, AC-18
- [ ] `pnpm vitest run packages/shared/src/similarRecipes.test.ts supabase/functions/_shared/taste-prompt.test.ts` → all pass → AC-14, AC-17, AC-21

### UI / manual
- [ ] Open the Whiskey Sour page → "Similar drinks" sits directly above "You may also like", shows at most 6 sour, whiskey adjacent drinks (Frisco Sour, Tequila Sour), never Whiskey Sour itself, and has no See more → AC-17, AC-18
- [ ] With no profile the subtitle reads "Similar in taste and ingredients"; after saving the quiz it adds " · tuned to your taste" and the row refetches without a reload (the `similar-recipes` key's `tasteKey` changes) → AC-17, AC-21
- [ ] Turn mocktails only on, open a mocktail page → only mocktail safe drinks appear → AC-18
- [ ] Block the `similar_recipes` request in devtools → the section shows the error with Retry; unblock and press Retry → the row loads → AC-17
- [ ] Switch the locale to `es` → the cards show Spanish names and the links still use the English slug → AC-17
- [ ] After deploying `generate-drink-idea`: with no profile, or with only ±1 values, ask for an idea → the Edge Function logs show no taste line. With Sour Strongly like and Sweet Strongly dislike → the idea leans sour, not sweet → AC-14
- [ ] With Strong Strongly like and mocktails only on → the idea never mentions strength, and the prompt has no taste line → AC-9, AC-14

### Value sourcing (milestone 3)
- [ ] The viewed recipe's axes and ingredients: a recipe with neither mapped axes nor non staple ingredients shows no Similar drinks section → `recipe_taste_axes` and `ingredients.is_staple` for `p_recipe_id`
- [ ] Same alcoholic status: on a non alcoholic recipe the row leans to non alcoholic drinks (check `alcoholic_status` of the six) → `recipes.alcoholic_status` of both recipes
- [ ] Tie break: two candidates with equal similarity appear in fame order → `recipes.fame_score`
- [ ] Subtitle suffix: shows only once the profile query resolves as existing, never while it loads → the client's profile query
- [ ] AI prompt line: a failed profile read (revoke the row read in a branch, or force an error) still returns an idea, and Sentry logs the `taste_read` warning → the Edge Function's own JWT read of `user_taste_profile`

### Acceptance criteria coverage (milestone 3)
- AC-14: taste-prompt tests and the AI idea steps · AC-17: check SQL limits, placement, subtitle, error, and locale steps · AC-18: check SQL reference order and mocktails step · AC-21: query key test and refetch step · AC-20: not built yet (task 7 is waiting on a spec update)

## Milestone 4: admin axis picker on web (build plan task 7)

### Commands
- [ ] Apply `supabase/migrations/20261204160000_admin_taste_axis.sql` in the SQL editor, then paste `supabase/tests/admin_taste_axis_check.sql` → every line reads PASS: one version of each flavor function, anon can't execute any, a new name stores its axis, a new name with no axis stores null, `tart` keeps its axis when sent as sweet, an unmapped taste tag stays null, a catalog tag is promoted and takes the axis, `salty` raises `invalid taste axis: salty` (even on a blank name) and writes nothing, `''` and a missing axis save null, an object, JSON null, a number element, and a non string name raise `invalid flavor entry`, the 51 character message is unchanged, a bare string still saves, a repeated name keeps the first axis, `null` leaves the flavor profile alone, a non admin gets `not authorized`, and approval stores the axis → AC-20
- [ ] Rerun `recipe_submissions_check.sql`, `recipe_submissions_lifecycle_check.sql`, `recipe_submissions_safety_check.sql`, `recipe_submission_photos_check.sql`, and `recipe_submission_screening_check.sql` → all PASS (their positional `null` flavor arguments still resolve against `jsonb`) → AC-20
- [ ] `select proname, pg_get_function_identity_arguments(oid) from pg_proc where proname in ('_upsert_recipe_core','admin_upsert_recipe','admin_approve_recipe_submission')` → three rows, each with `p_flavor_profile jsonb` → AC-20
- [ ] Deploy `admin-approve-submission`, then regenerate `packages/shared/src/database.types.ts` → the only `p_flavor_profile` lines read `Json` (already hand set; the regenerated file shows no diff there) → AC-20
- [ ] `pnpm exec vitest run packages/shared/src/adminRecipes.test.ts packages/shared/src/submissions/api.test.ts` → `toFlavorProfilePayload` (null passthrough, trim, blanks, first axis wins, whitespace runs) and both payload tests pass → AC-20

### UI / manual
- [ ] As the admin, open a recipe's edit form and throttle the network so the flavor names list is slow → no flavor row shows a Counts as picker or a read only taste until the list arrives → AC-20
- [ ] Type a new flavor "Zingy" → a "Counts as" dropdown appears next to it with None plus the eight tastes in the page's locale (Strong for boozy); pick Sour and save → in the database `tags.taste_axis = 'sour'` for zingy → AC-20
- [ ] Open another recipe and add "zingy" (any case, extra spaces) → no dropdown; the row reads "Counts as: Sour" → AC-20
- [ ] Add an existing unmapped taste tag (for example `smooth`) → the row reads "Counts as: No taste", no dropdown → AC-20
- [ ] Type a new name, pick Fruity, then edit the name's spelling → the Fruity pick stays; paste "a, b, c" into a flavor field → three rows, each with Counts as None → AC-20
- [ ] Type a catalog tag's name (one listed under Tags, not Flavors) as a flavor, pick Refreshing, save → that tag becomes a taste tag with `taste_axis = 'refreshing'` → AC-20
- [ ] Save a recipe without touching the flavor rows → the request sends `p_flavor_profile: null` and the recipe's flavor profile and lock are unchanged → AC-20
- [ ] Review a pending submission at `/en/admin/submissions/<id>`, add a new flavor with Counts as Spicy, approve → the approved recipe has the flavor and its tag has `taste_axis = 'spicy'` → AC-20
- [ ] Switch the site to another locale (for example `/ja/admin/recipes/<id>/edit`) → the hint, "Counts as", None, and the taste names are translated, with no missing key warnings in the console → AC-20, AC-23

### Acceptance-criteria coverage
- AC-20: the check SQL, the overload query, the payload tests, and the form and approval steps above · AC-23 (admin strings only): the locale step

## Milestone 5: mobile (build plan task 8)

### Commands
- [ ] `pnpm --filter mobile typecheck` → exits 0 → AC-1 to AC-21 (mobile wiring)
- [ ] `pnpm --filter mobile lint` → 0 errors → all
- [ ] `pnpm exec vitest run apps/mobile/src/i18n` → the placeholder list (with `tasteProfile.stepAccessibleName`) and locale parity tests pass → AC-2, AC-23

### UI / manual (dev client, a fresh guest)
- [ ] Open Account → a "Taste profile" button opens the taste profile screen → AC-8
- [ ] On a slow network, open the screen as a user with a profile → a skeleton shows, never the first take quiz; with the network off it shows the load error and Retry, and Retry loads it once back online → AC-3
- [ ] As a guest with no profile, the screen shows eight tastes in the order Sweet, Sour, Bitter, Strong, Fruity, Refreshing, Creamy, Spicy, each with a one line description and five steps, all on Neutral → AC-1
- [ ] With VoiceOver or TalkBack, focus a step → it reads as a radio in a group named for the taste, with a name like "Bitter, strongly dislike" and its checked state → AC-2
- [ ] Change some tastes and go back without saving → nothing is saved (the screen still shows the first take quiz on return) → AC-3
- [ ] Set Sour to Strongly like and Sweet to Strongly dislike, press "Save my tastes" → one `user_taste_profile` row with all eight values; the screen shows the saved line with "Search drinks for you" and "Go to the homepage" → AC-3, AC-6
- [ ] Press "Search drinks for you" → search opens on For you, with the note "Sorted by your taste profile · Edit"; Edit opens the taste profile screen → AC-10, AC-11
- [ ] Change one taste → the control moves at once, there is no Save button, and one upsert follows about 800 ms after the last tap; then the search list and recipe page rows refetch without a manual refresh → AC-4, AC-21
- [ ] With the network off, change a taste → after the save fails the control rolls back and an inline error with Retry shows; Retry saves once back online → AC-4
- [ ] Press "Reset my tastes" → a confirmation alert; confirm → the row is deleted, the first take quiz shows, and on search For you disappears and the sort reads Popular → AC-5, AC-10
- [ ] Home with no profile → the "Tell us what you like" card shows below the region shortcuts; press × → it hides at once, and stays hidden after killing and relaunching the app (AsyncStorage `tasteQuizCardDismissed`) → AC-7
- [ ] Home with a profile → no card; while the profile loads or has failed (network off on launch) → no card → AC-7
- [ ] Fresh launch with a profile, open search without touching the sort → the list loads once, already on For you (no Popular list first); pick Popular, leave search, come back → still Popular → AC-10
- [ ] Fresh launch with no profile → search shows only Popular and A to Z → AC-10
- [ ] Open a Whiskey Sour recipe → a "Similar drinks" row of up to 6 drinks, directly above "You may also like", never the Whiskey Sour itself, no See more; the subtitle ends "· tuned to your taste" only with a profile → AC-17
- [ ] Open a recipe with no mapped tastes and only staples → no Similar drinks section; with the network off → an error with Retry → AC-17
- [ ] Switch the app language (for example to 日本語) → the quiz, card, note, and Similar drinks strings are translated, with no missing key warnings in the Metro log → AC-23

### Value sourcing (milestone 5)
- [ ] "Has a profile" on mobile comes from `['taste-profile', userId]`: sign in as a second account on the same device → that account's own profile (or none) drives the card, the For you option, and the subtitle, never the first account's → AC-6, AC-21
- [ ] `tasteKey` on mobile is the profile's `updated_at`: after an edit, the recipe page recommendations and drink ideas query keys hold the new timestamp, and with no profile they hold `none` → AC-21
- [ ] `userTouchedSort` lives only in memory: pick A to Z, then create a profile → search stays on A to Z this session; relaunch the app → search defaults to For you → AC-10

### Acceptance-criteria coverage (milestone 5)
- AC-1, AC-2, AC-3, AC-4, AC-5: the screen steps · AC-6: the save and second account steps · AC-7: the card steps · AC-8: the account step · AC-10, AC-11: the search steps and `userTouchedSort` · AC-17: the Similar drinks steps · AC-21: the refetch and `tasteKey` steps · AC-23 (mobile strings): the language step. AC-9 (Strong hidden in mocktails mode) is built on mobile but is checked in the Finish milestone with the analytics.

## Milestone 6: finish (build plan task 9)

### Commands

- [ ] `pnpm exec vitest run packages/shared/src/tasteAnalytics.test.ts` → 6 tests pass: the eight values, `changed_tastes` in quiz order, null when nothing changed, the 1 based position → AC-22
- [ ] `pnpm exec vitest run apps/web/src/i18n apps/mobile/src/i18n` → locale parity and placeholder tests pass on both apps → AC-23
- [ ] `pnpm --filter web typecheck` and `pnpm --filter mobile typecheck` → no errors → AC-22

### UI / manual (web and mobile, PostHog live events open, analytics consent given)

- [ ] Turn mocktails only mode on, open the taste profile page or screen → Strong is gone from the quiz and the editor; turn it off → Strong is back with its saved value unchanged → AC-9
- [ ] With mocktails only on, change Sweet in the editor and wait for the autosave → the saved row still holds the earlier `boozy` value (check in the table editor) → AC-9
- [ ] As a fresh guest, take the quiz and press "Save my tastes" → one `taste_quiz_completed` with the eight values, `platform` (`web` or `mobile`), and `mocktails_only` → AC-22
- [ ] In the editor, change Sour and Spicy within 800 ms → one `taste_profile_updated` with `changed_tastes: ["sour", "spicy"]`; change a value and change it back within 800 ms → no event → AC-22
- [ ] Turn the network off, change a value, wait for the rollback → no `taste_profile_updated` → AC-22
- [ ] Press Reset and confirm → one `taste_profile_reset` → AC-22
- [ ] On the homepage with no profile, double click (or double tap) the card's × → the card hides and exactly one `taste_quiz_card_dismissed` arrives → AC-22
- [ ] On a recipe page, open the third Similar drinks card → `similar_drink_clicked` with this recipe as `from_recipe_id`, the opened one as `to_recipe_id`, and `position: 3` → AC-22
- [ ] On search, pick For you → `search_sort_changed` with `to: "for_you"`; a load where the default lands on For you by itself sends no event → AC-22
- [ ] Web: tab into a taste and press Right Arrow twice → the selection (not just the focus ring) moves two steps, and the autosave fires once after 800 ms; tabbing in, or clicking a step, sends nothing extra → AC-2
- [ ] Switch through every locale (en, es, fr, hi, ja, ko, pt, ru, zh) on the taste page, the homepage card, the search note, and Similar drinks → every string is translated, with no missing key warnings → AC-23

### Value sourcing (milestone 6)

- [ ] `platform`: web events read `web`, mobile events read `mobile`, never mixed → AC-22
- [ ] `mocktails_only`: toggle the mode, then edit a taste → the next `taste_profile_updated` carries the new mode (the long lived autosave queue picks up the change) → AC-22
- [ ] The values in `taste_profile_updated` match the saved row after the save, not the optimistic state of a failed save → AC-22

### Acceptance-criteria coverage (milestone 6)

- AC-2: the web arrow key step (the mobile radio step is in milestone 5) · AC-9: the mocktails UI steps (ranking is in milestones 2 and 3) · AC-22: the shared tests and every event step · AC-23: the all locale pass and the locale tests
