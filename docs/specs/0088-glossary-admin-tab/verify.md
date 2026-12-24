# Verify: glossary admin tab · spec 0088 · updated 2026-12-09
_Steps derived from spec 0088 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Sign in as the admin test account (`test@bartendingapp.dev`) unless a step says guest.

## UI / manual
- [ ] Admin nav shows "Glossary" right after "Articles"; as a guest, `/en/admin/glossary`, `/en/admin/glossary/new`, and `/en/admin/glossary/<id>` all redirect to `/en` with no term data in the page → AC-1
- [ ] `/admin/glossary` lists all terms sorted by English name (then slug); each row shows name, slug, Shown or Hidden, coverage "{n}/8" with "need update" and "missing" counts when not zero, "No forms in {n}", the Read more state ("None", or title plus Published or Not published), and the last updated date in the page locale → AC-2
- [ ] Search "shake", then tick Hidden and No Read more: the URL carries `q`, `hidden`, `noReadMore`; open a row and press Back, the same search and filters remain; a filter set that matches nothing shows "No terms match these filters" → AC-2
- [ ] Hide a term from its list row, then open a recipe whose instructions used it: the word is plain text; Show it again and the link returns on the next load → AC-3, AC-10
- [ ] Open `dry-shake`: read only slug, the "Link in text" switch, the Read more picker (Draft, Published, Archived badges; a non published pick shows its warning), read only created and updated dates, then 9 locale sections, English first, headed in native names, each with name, definition and a live "{n}/280" count, forms, and status (not on English); `/admin/glossary/not-a-uuid` and a random uuid show the not found page → AC-4
- [ ] On `/admin/glossary/new`, type "Reverse dry shake": the slug suggests `reverse-dry-shake` until you edit it; "Link in text" starts on; an existing slug shows "This slug is already used" and saves nothing; a good save lands on `/admin/glossary/<id>` with the slug read only → AC-5
- [ ] Blank out a non English locale completely and save: its row and forms are gone; give a locale a name but no definition: the field error blocks the save; a locale with name and definition but no forms shows "Never links in this language" and saves → AC-6
- [ ] Change the English definition of `dry-shake` and save: "Saved" shows, all 8 other locales show Needs update, and the recipe page shows the new English definition on reload → AC-6, AC-7, AC-10
- [ ] Fix one English typo, tick "Still correct" on all 8 locales, save: all stay Current and their text is unchanged; changing only forms never changes any status → AC-7
- [ ] With some locales Needs update, run "Draft translations with AI": confirm the replace prompt, the drafted locales show "AI draft, review before saving"; Undo restores every field; draft again and save: all show Current; Redraft on one Current locale fills only that one → AC-8
- [ ] Add the ko form "쉐이크": "In {n} recipes" and any "Inside a longer word" list appear; a form with 0 shows "Matches nothing"; a one character zh form blocks the save; a form equal to another term's form after folding shows "Already a form of {name}"; each locale shows "Links in {n} recipes", or "Never links" when it has no forms or the switch is off → AC-9
- [ ] Open the same term in two tabs, save in one, then save in the other: the second shows "This term changed since you opened it…" with Reload, and nothing is written; same for Hide on a stale list → AC-11
- [ ] Delete a throwaway term: the confirm names it, Cancel deletes nothing, Delete removes it and returns to the list; its Learn page link disappears on the next load → AC-12, AC-10
- [ ] With unsaved edits (and again with only an unsaved AI draft), click Articles in the nav, the page's Back link, browser Back, reload, and close the tab: each asks first → AC-15
- [ ] Switch the admin to `ja` and `hi` and walk the list and editor: every glossary string is translated, no missing key warnings in the dev server log or console → AC-16

## Commands
- [ ] Paste `supabase/tests/glossary_admin_check.sql` into the SQL editor and run it: every line of the report says PASS → AC-1, AC-3, AC-6, AC-7, AC-11, AC-12, AC-13
- [x] Live schema: `glossary_term_translations` has `content_hash` and `source_en_hash`, both checks exist, the three `admin_*_glossary_term` RPCs exist, no non English row has a null `source_en_hash` → AC-7, AC-13
- [ ] POST to `draft-glossary-translations` with no session → 401; with a signed in non admin user's token → 403 → AC-1
- [ ] `npx tsx scripts/apply-glossary-terms.ts --update` (in `packages/shared`) exits 1 with the "removed (spec 0088)" message; generating with a reviewed entry whose slug already exists leaves it out and prints the slug; the written SQL has no delete of the whole table and starts with the "apply blocked" guard → AC-14
- [x] `pnpm vitest run packages/shared/src/adminGlossary.test.ts packages/shared/src/glossaryChecks.test.ts packages/shared/src/glossarySeed.test.ts supabase/functions/draft-glossary-translations/glossary-draft.test.ts` → all pass, including the prompt rules copy check → AC-8, AC-9, AC-14

## Value sourcing
- [ ] List status: change only the `ko` definition and save; only `ko` moves back to Current, the list's coverage updates on return → AC-7 (`source_en_hash` vs English `content_hash`)
- [ ] Last updated date: view the list in `en` and `ja`; the date format follows the page locale → AC-2
- [ ] "Links in {n}": temporarily hide a competing term that shares words in that locale; the count for this term rises on the next check → AC-9 (other terms from the database, this term from the screen)
- [ ] AI draft samples: a term whose English forms match no recipe shows "No sample recipes, check the forms closely" and still drafts → AC-8

## Acceptance-criteria coverage
- AC-1 nav and redirect step, SQL check, Edge Function step · AC-2 list steps, date step · AC-3 hide step, SQL check · AC-4 editor layout step · AC-5 new term step · AC-6 blank and save steps · AC-7 English change, Still correct, ko only steps · AC-8 AI draft steps · AC-9 form check steps · AC-10 recipe page and Learn reload steps · AC-11 two tabs step · AC-12 delete step · AC-13 SQL check, schema step · AC-14 script step · AC-15 leave guard step · AC-16 locale strings step
