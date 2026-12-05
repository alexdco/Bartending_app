# Verify: Save my version of a recipe · spec 0083 · updated 2026-12-05
_Steps derived from spec 0083 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Run the UI steps on web first, then the same on mobile (a dev client build of the current branch)._

## UI / manual
- [x] Open any recipe as a guest → "Make my version" sits near the ingredient list → AC-1
- [x] Tap it → the editor opens prefilled with "My {recipe}", every line in order (localized name plus measure), and the localized instructions; the page source has `noindex` and `/sitemap.xml` has no `my-version` or `saved/versions` → AC-1
- [x] In the editor, change a measure, add a line, remove one, and move one up and down → each works; the move buttons read "Move {ingredient} up" to a screen reader → AC-2, AC-23
- [x] Type "Lime" and pick the suggestion → the line links; then edit its text → the link drops and "Not in our ingredient list" shows → AC-2
- [ ] Blank the name, or add a 21st line → a field error shows and Save is blocked; open the editor on a recipe whose prefill breaks a limit → the errors show at once → AC-3
- [x] Put `<b>hi</b>` and two lines in the instructions → after Save they show as plain text with the line break kept → AC-3
- [x] Save six versions of one recipe → the sixth fails with "You already have 5 versions of {recipe}" → AC-4
- [ ] Save → you land on the recipe with the new version selected; while saving, Save is disabled; offline, the save fails with "Couldn't save your version, try again" and the typed text stays → AC-5
- [x] Change something, then press back (or close the tab on web) → "Discard your changes?" asks first → AC-5
- [x] On the recipe page → the switcher shows "Original" then your versions, oldest first; it is announced as a tab list with the selected tab → AC-6, AC-23
- [x] Select a version → its lines and instructions show, with "changed" and "added" marks in text and a "Removed: {ingredient}" list; the image, glass, tips, ratings, comments, and My notes stay the original's → AC-6
- [x] Insert a line at the top of a version → only that line is marked "added"; the others are not marked → AC-6
- [x] Reload with the version selected → it stays selected (web `?version=`, mobile `version` param); a made up id shows Original → AC-6
- [x] With a version selected, switch units, read the strength line, and open batch → all use the version's lines; no pantry or shopping list buttons on its lines; the mocktail switch is hidden → AC-7
- [ ] As the admin, change the original's instructions → the version shows "The original has changed since you saved this version"; Dismiss hides it, and an open editor on that version still saves (not stale) → AC-8
- [ ] As the admin, soft delete the original → the version opens in the standalone view with "Based on {name} (no longer available)" and the placeholder glass; restore it → it links back → AC-9
- [x] Saved page → "My versions" sits directly under "Made it" with "N versions" and the latest original's image; open it → grouped by original, newest first, each row with "Updated {date}" and its status → AC-10
- [x] Turn on the mocktail switch → "Save as my version" shows; it opens the editor with the swaps applied, "My {recipe} mocktail", origin `mocktail` → AC-11
- [ ] In Quick Build with an 86'd ingredient → each swap shows "Save as my version" (never on a house recipe); it opens with only that line swapped and its adjusted amount → AC-12
- [x] Turn on mocktails only → versions with a free text or alcoholic line leave the switcher, My versions, and the Saved count; turn it off → they return → AC-13
- [x] Delete a version from the header, the standalone view, and the editor → "Delete {name}? This can't be undone." asks first; Original then shows and My versions updates → AC-14
- [x] As a guest → "Sign in to submit your version"; in mocktails only mode no Submit shows at all → AC-15
- [ ] Signed in, tap Submit → the submit form opens prefilled with the version's name, lines, and instructions, the original's glass, and the right alcoholic status → AC-15
- [ ] After submitting → the version shows "Waiting for review" and no Submit; reject it as the admin → "Not accepted" with the reason and "Submit again", which opens the edit form with the version's current content → AC-16
- [ ] Approve a submission made from a version → its recipe page shows "A riff on {original}" linking to it; the web page JSON-LD has `isBasedOn`; the admin review screen showed "Based on {original}" → AC-17
- [x] Open the same version on two devices, save on one, then save on the other → "This version changed on another device. Reload to see it" with Reload, and the typed edits stay → AC-18
- [ ] Sign in as a second account and as the admin → none of the first account's versions appear; print, share card, and Open Graph image show the original only → AC-19
- [ ] Switch to each of the 9 locales → every new string is translated and "N versions" uses the right plural → AC-23
- [ ] In PostHog: a create and an edit send `recipe_version_saved` (`created` / `updated`, origin, recipe id, line counts); a delete sends `recipe_version_deleted`; Submit and Submit again send `recipe_version_submit_opened` with `resubmit` false and true; no event holds a name, line text, or instructions → AC-22

## Value sourcing
- [ ] Create a version as a guest, then upgrade that guest to a Google account → the versions stay (same user id) → AC-20
- [ ] Hard delete an original (database only) → its versions stay with "no longer available", and any submission's link becomes empty → AC-9, AC-21

## Commands
- [ ] Paste `supabase/tests/recipe_versions_check.sql` into the SQL editor → every line in the report is PASS → AC-3, AC-4, AC-8, AC-9, AC-13, AC-15 to AC-21
- [x] `pnpm vitest run packages/shared/src/recipeVersions.test.ts packages/shared/src/recipeVersionSubmission.test.ts packages/shared/src/recipeVersionStart.test.ts packages/shared/src/recipeVersionAnalytics.test.ts` → all pass → AC-2, AC-3, AC-6, AC-11, AC-12, AC-15, AC-22
- [x] `pnpm test` → all pass (locale parity, plural, and placeholder checks included) → AC-23

## Acceptance-criteria coverage
- AC-1 UI 1 and 2 · AC-2 UI 3 and 4 · AC-3 UI 5 and 6, check file · AC-4 UI 7, check file · AC-5 UI 8 and 9 · AC-6 UI 10 to 13 · AC-7 UI 14 · AC-8 UI 15, check file · AC-9 UI 16, value sourcing 2, check file · AC-10 UI 17 · AC-11 UI 18 · AC-12 UI 19 · AC-13 UI 20, check file · AC-14 UI 21 · AC-15 UI 22 and 23, check file · AC-16 UI 24, check file · AC-17 UI 25, check file · AC-18 UI 26, check file · AC-19 UI 27, check file · AC-20 value sourcing 1, check file · AC-21 value sourcing 2, check file · AC-22 UI 29, unit tests · AC-23 UI 3, 10, 28, `pnpm test`
