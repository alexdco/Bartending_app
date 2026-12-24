# Verify: More syrup kinds and Learn coverage · spec 0098 · updated 2026-12-19
_Steps derived from spec 0098 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual

- [ ] Web, signed in as the test account: add "Rich Honey Syrup (2:1 Honey-To-Water Ratio)" to the pantry → its row shows "Made it? Add date" → AC-1, AC-5
- [ ] Open the date editor on that row → the Type choice shows "1:1" (selected by default) and "Rich 2:1 or 3:1" → AC-3
- [ ] Pick "Rich 2:1 or 3:1" and save today's date → the row reads "keeps about 28 days" → AC-2, AC-3
- [ ] Edit it to 21 days ago → Fresh. 22 days ago → Use soon. 28 days ago → Past safe window, and the warning banner lists it → AC-2
- [ ] Reopen the editor → "Rich 2:1 or 3:1" is still selected; "Made a fresh batch" keeps rich → AC-3
- [ ] Open the editor on a plain Honey Syrup row and pick 1:1 → "keeps about 14 days" (unchanged) → AC-2
- [ ] Add "Mixed Berry Shrub" → the kind label reads "Shrub", the editor shows no Type choice, and a saved date reads "keeps about 28 days" → AC-1, AC-2, AC-3
- [ ] Open the editor on Grenadine, Orgeat, a flavored syrup, and Shrub → no Type choice on any of them → AC-3
- [ ] Open the editor on Simple Syrup → the rich option reads "Rich 2:1" (not the honey label) → AC-3
- [ ] Web admin, Ingredients: open the "Syrup kind" select → Shrub is listed after Flavored; set it on a test row and save → it sticks → AC-1, AC-12
- [ ] In the editor, Tab to "How long syrups keep" → it gets a visible focus ring; Enter opens "Simple Syrup and Other Bar Syrups, Explained" under `/en/learn/other/...` → AC-8
- [ ] Switch to Spanish and repeat → the link reads "Cuánto duran los jarabes" and opens the article under `/es/learn/other/...` → AC-8, AC-12
- [ ] Tap the link → PostHog gets `syrup_storage_link_opened` with only `kind` and `platform: "web"` → AC-11
- [ ] Mobile: open the editor on a honey row → Type shows "1:1" and "Rich 2:1 or 3:1"; tap "How long syrups keep" → the sheet closes and the article opens; the event fires with `platform: "mobile"` → AC-3, AC-8, AC-11
- [ ] Mobile with VoiceOver or TalkBack: the link is read as a link named "How long syrups keep"; the Type choice is read as a radio group named "Type" with the honey rich label → AC-8, AC-12
- [ ] Read the live article → it has an orgeat section and a shrub section, and its storage section ends with "How long each keeps" in this order: simple 1:1, rich 2:1, grenadine, honey 1:1, rich honey, orgeat, infused or flavored, shrubs → AC-6
- [ ] Save a rich honey batch, then let it go past 28 days → its recipes still show as makeable in drink ideas and search → AC-13
- [ ] An older mobile build (from before this change), if you have one: a shrub row shows no tracker, and a rich honey batch shows 14 days; nothing crashes → AC-10

## Commands

- [ ] `pnpm --filter @bartendingapp/shared exec vitest run src/homemadeSyrup.test.ts src/homemadeSyrupArticle.test.ts src/analytics.test.ts` → all pass (kind list twin, rich kinds twin, windows, boundaries, article phrases, event shape) → AC-2, AC-4, AC-7, AC-11
- [ ] Paste `supabase/tests/homemade_syrup_check.sql` in the SQL editor → every line passes, including "kind list equals SYRUP_KINDS keys", "rich succeeds on exactly simple,honey", "an admin sets shrub", and "cordial gets invalid_kind" → AC-1, AC-4
- [ ] `select md5(body_markdown), summary from public.learn_articles where id = '73be1b10-c078-414f-a12f-1c18da1e8346'` → `258b6de1ec8e5da4105cd55a3ed59734`, and the summary names honey syrup, orgeat, and shrubs → AC-6, AC-7
- [ ] Paste `20261219140000_learn_syrup_storage.sql` again → it raises "the article body is not the spec 0033 text" and changes nothing → AC-7
- [ ] `select normalized_name, syrup_kind from public.ingredients where normalized_name in ('rich honey syrup (2:1 honey-to-water ratio)', 'mixed berry shrub', 'cinnamon syrup', 'peach syrup', 'turbinado or demerara syrup', 'rosemary-infused maple syrup', 'fresh pressed ginger juice (mixed with an equal part of sugar)')` → the first five are honey, shrub, flavored, flavored, simple; the two "your call" rows are null → AC-5
- [ ] Look up `match_recipes_to_pantry`, `recommend_recipes`, `rank_unlock_ingredients`, and `unlock_recipe_pairs` with `pg_get_functiondef` → none of them reads `homemade_batches` or `syrup_kind` (checked 2026-12-19) → AC-13
- [x] Locale parity tests on both apps pass with the three new keys in all nine locales (web 35, mobile 60, run 2026-12-19) → AC-12

## Value sourcing

- [ ] Shrub is trackable: the `fetch_pantry_items` row for Mixed Berry Shrub has `syrup_kind = 'shrub'`, and the row shows a tracker
- [ ] "Shrub" label: switch to Japanese → the kind label comes from `homemadeSyrup.kind.shrub` in ja, not English
- [ ] Window for rich honey or shrub: change the variant on a honey row → the window text follows `SYRUP_KINDS` (14 versus 28)
- [ ] Whether Type shows: this follows `syrupHasTypeChoice(kind)`, so only simple and honey show it
- [ ] Rich label text: simple reads "Rich 2:1" and honey reads "Rich 2:1 or 3:1", in every locale
- [ ] Default type: a new date on the rich honey catalog row defaults to 1:1; an edit shows the stored type
- [ ] Article id, title, and category: the web link's slug contains `73be1b10-c078-414f-a12f-1c18da1e8346`, and the mobile route is `/learn/other/73be1b10-c078-414f-a12f-1c18da1e8346`
- [ ] Web slug: an article URL with a changed title part still opens the article, because the route resolves by id
- [ ] Locale prefix (web): the link keeps the current locale (`/es/...` when browsing in Spanish)
- [ ] Link event kind: tapping from a shrub row sends `kind: "shrub"`; from a honey row, `kind: "honey"`
- [ ] Seed rows: exactly the five approved names are tagged (see Commands)
- [ ] Article expected old md5, new body, and summary: see Commands
- [ ] Article storage times: each phrase in "How long each keeps" equals the `SYRUP_KINDS` days under the fixed mapping (`homemadeSyrupArticle.test.ts`)

## Acceptance-criteria coverage

- AC-1 shrub kind: UI steps 7, 10; SQL check
- AC-2 windows: UI steps 3, 4, 6, 7; vitest
- AC-3 type picker: UI steps 2, 3, 5, 8, 9, 14
- AC-4 server rules: SQL check; vitest twins
- AC-5 seed: UI step 1; seed rows query
- AC-6 article coverage: UI step 16; md5 and summary query
- AC-7 article review gate: md5 query, rerun raises, article vitest
- AC-8 editor link: UI steps 11, 12, 14, 15
- AC-9 sourced windows: the comment beside `SYRUP_KINDS` and `rationale.md`, "Window sources" (review only)
- AC-10 older clients: UI step 18; `pantrySyrupFromRow` vitest (the cordial case)
- AC-11 analytics: UI steps 13, 14; analytics vitest
- AC-12 locales and accessibility: UI steps 10, 12, 15; locale parity tests
- AC-13 matching unchanged: UI step 17; `pg_get_functiondef` check
