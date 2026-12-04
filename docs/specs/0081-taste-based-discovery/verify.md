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
