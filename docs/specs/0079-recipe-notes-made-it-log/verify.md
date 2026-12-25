# Verify: Personal recipe notes and made it log · spec 0079 · updated 2026-12-03
_Steps derived from spec 0079 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual (web, then the same on mobile once the new dev client is built)
- [ ] Open any recipe as a guest → "My notes" sits after the instructions with "Only you can see this"; a skeleton shows while it loads → AC-1
- [ ] View the page source of the same recipe → no note text, count, or entry appears in the server HTML → AC-1, AC-10
- [ ] Block the network for `fetch_recipe_journal` → "Couldn't load your notes" with Retry; the rest of the page still works → AC-1
- [ ] Add a note with leading spaces and two lines → it saves trimmed and shows both lines as plain text; a pasted link is not clickable → AC-2
- [ ] Type past 1000 characters → input stops at 1000; the counter is announced by the screen reader once 100 or fewer remain → AC-2, AC-13
- [ ] Edit the note to only spaces and Save → the note is deleted and "Add a note" returns → AC-2
- [ ] Open the note box, then switch tabs and back → the refetch doesn't replace the typed text → AC-2
- [ ] Fail a save (offline) → the typed text stays and "Couldn't save your note, try again" shows → AC-2
- [ ] Tap "I made this" twice → the count goes up at once, "Made it 2 times, last on {today}" shows, both entries are at the top of the latest 3 → AC-3, AC-4
- [ ] With 20 makes of one drink today, tap again → "You've logged {drink} 20 times today" and the count goes back down → AC-3
- [ ] With no makes → "You haven't logged this drink yet", no count line, no "See all" → AC-4
- [ ] Edit an entry: the date input stops at today and at 1 January 2000; set yesterday with a comment → the entry moves to its new place → AC-5
- [ ] Move an entry onto a day with 20 makes of that drink → "You've already logged {drink} 20 times on that day" → AC-5
- [ ] Remove an entry → it turns into "Entry removed · Undo" at once, the count drops, and the screen reader hears "Entry removed" → AC-6
- [ ] Undo within 5 seconds → the entry is back in the same place with the same date and comment → AC-6
- [ ] Remove two entries one second apart → each row disappears on its own 5 second timer → AC-6
- [ ] Remove, then close the tab right away → the entry stays deleted after reload → AC-6
- [ ] Saved page → a "Made it" row sits directly under Favorites with "N makes" and the newest drink's thumbnail; with no makes it reads "0 makes" with the placeholder glass → AC-7
- [ ] Open Made it → "{makes} makes, {drinks} different drinks", entries newest first under month headings; Load more keeps a month continuous across pages and hides once the last page is short → AC-7
- [ ] Made it page source → `robots` is noindex; `/sitemap.xml` has no `saved/made-it` → AC-7
- [ ] Turn on mocktails only → alcoholic drinks' entries leave the list, both totals, and the Saved row; turn it off → they return → AC-8
- [ ] Admin soft deletes a recipe you logged → it leaves history and totals; restore it → it returns → AC-9
- [ ] Sign in as a second account (and as the admin) → none of the first account's notes or entries appear anywhere → AC-10
- [ ] Print a recipe with a note → the panel isn't in the printout; the share card and Open Graph image show no journal data → AC-10
- [ ] Tab through the panel → "I made this" reads "Log that you made {drink}", Edit and Remove read "Edit entry from {date}", month headings are real headings → AC-13
- [ ] Switch to each of the 9 locales → every new string is translated, counts use the right plural form → AC-13
- [ ] In PostHog: a note create, edit, and clear send `recipe_note_saved` with `created`, `updated`, `deleted`; a log sends `drink_logged` with `source: recipe_page`; edit, remove, and Undo send nothing; no event holds note or comment text → AC-12

## Value sourcing
- [ ] Set the device clock to 23:30 local in a zone behind UTC (e.g. America/Los_Angeles) and log → the entry is dated the local day, not tomorrow → Value sourcing "today", AC-3
- [ ] Set the device zone to UTC+14 (Pacific/Kiritimati) and log → it saves (the database allows UTC today plus 1) → AC-11
- [ ] View an entry dated the 1st in a zone behind UTC → it shows the 1st, not the previous day; the month heading matches → Value sourcing "dates"
- [ ] Log as a guest, then upgrade that guest to Google → the notes and log stay (same user id) → Value sourcing `user_id`
- [ ] Undo after a refetch → the restored entry keeps its original logged time and order → Value sourcing "Undo"
- [ ] A history row's name is translated in `es` and its link opens the right recipe → Value sourcing "history rows"

## Commands
- [ ] Paste `supabase/tests/recipe_journal_check.sql` into the SQL editor → every line in the report is PASS → AC-2 to AC-11
- [ ] `pnpm vitest run packages/shared/src/recipeJournal.test.ts` → all pass → AC-3, AC-7, AC-12
- [ ] `pnpm test` → all pass (locale placeholder and route metadata checks included) → AC-13

## Acceptance-criteria coverage
- AC-1 UI 1 to 3 · AC-2 UI 4 to 8, check file · AC-3 UI 9 and 10, value sourcing 1 · AC-4 UI 9 and 11 · AC-5 UI 12 and 13 · AC-6 UI 14 to 17 · AC-7 UI 18 to 20 · AC-8 UI 21 · AC-9 UI 22, check file · AC-10 UI 2, 23, 24, check file · AC-11 check file, value sourcing 2 · AC-12 UI 27, unit tests · AC-13 UI 5, 25, 26, `pnpm test`
