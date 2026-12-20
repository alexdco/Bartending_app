# Verify: Submission edits and the daily cap · spec 0086 · updated 2026-12-20
_Steps derived from spec 0086 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Run the UI steps on web first, then the same on mobile (a dev client build of the current branch). Set counts by hand in the SQL editor where a step says so, for a throwaway signed in account, and put them back afterwards._

## UI / manual
- [ ] Signed in, send a new recipe from the submit form → it saves as pending, and in the SQL editor that account's `recipe_submission_usage` row for today shows `count` 1, `edit_count` 0 → AC-1
- [x] Set that account's `count` to 10 for today, then fix a typo in the pending recipe and save → it saves, `count` stays 10, `edit_count` goes to 1 → AC-2 (scope Done when)
- [x] Still at `count` 10, start a brand new recipe and send it → "You've sent 10 new recipes today. Try again tomorrow. You can still edit the ones you've sent." and no new row → AC-1, AC-8
- [x] Withdraw a pending recipe → today's `count` does not go down; sending a new one afterwards still uses a new slot → AC-1
- [x] Edit one pending recipe with a real change 5 times → each saves; the 6th shows "You've edited this recipe 5 times today. Try again tomorrow." and the recipe keeps its 5th version → AC-3, AC-8
- [ ] Set that recipe's `edit_day` to yesterday, then edit it again → it saves, and the row shows `edit_day` today and `edit_count` 1 → AC-3
- [x] Set today's usage `edit_count` to 20, then edit a different recipe that still has edits left → "You've made 20 edits today. Try again tomorrow." and nothing changes → AC-4, AC-8
- [x] Open a pending recipe and press save without changing anything (or only add spaces around the name) → it saves, but `edit_count`, `submitted_at`, `updated_at`, and the screening status stay the same, and no screening request is queued → AC-6
- [x] Have the admin reject a recipe, then open it and save it unchanged → it goes back to pending, the reason clears, and both edit counts go up by 1; `count` does not move → AC-5, AC-6
- [ ] With 5 other pending recipes, edit and send a rejected one → the existing "5 recipes waiting for review" message, and both edit counts are unchanged → AC-5
- [ ] The submit form shows no "edits left" counter anywhere → AC-8
- [ ] Switch the app language through all 9 locales and trigger each of the three messages → each shows in that language, never an untranslated key → AC-8
- [ ] As admin, approve one recipe and reject another that each have edits today → their `edit_day` and `edit_count` stay as they were → AC-9

## Commands
- [x] Paste `supabase/tests/recipe_submissions_check.sql` into the SQL editor → every line PASS, including "0086 AC-2 an edit at count 10 succeeds" and "0086 AC-1 the 11th new submission … gets daily_cap" → AC-1, AC-2, AC-9
- [x] Paste `supabase/tests/recipe_submissions_lifecycle_check.sql` → every line PASS, including all the "0086" lines → AC-1, AC-3, AC-4, AC-5, AC-6, AC-9
- [x] Run the two tab script `supabase/tests/recipe_submission_edit_cap_concurrency_check.sql` → tab A returns a row, tab B waits and then gets `edit_cap`; step 4 shows `Race Sour A`, `edit_count` 5, usage `edit_count` 1 → AC-7
- [x] `pnpm exec vitest run packages/shared/src/submissions` → `edit_cap` and `edit_daily_cap` map to `errorEditCap` and `errorEditDailyCap` → AC-8
- [ ] Run the remaining submission checks (`recipe_submission_screening_check.sql`, `recipe_submission_photos_check.sql`, `recipe_submissions_safety_check.sql`) → still all PASS → AC-9

## Value sourcing
- [x] Create vs edit is decided by whether the id already exists: a save with a fresh id counts toward `count`, a save with an existing id never does → create or edit
- [ ] Today is the UTC day: run a save just after UTC midnight with a local timezone that is still on the previous day → the usage row and `edit_day` use the new UTC date, not the local one → today
- [x] Daily new count: only `recipe_submission_usage.count` for (author, UTC today) is checked against 10, and only on create → daily new count
- [ ] Submission edits today: a recipe with `edit_count` 5 but `edit_day` yesterday counts as 0 used → submission edits used today
- [ ] User edits today: a usage row for yesterday with `edit_count` 20 does not block today → user edits used today
- [ ] New `edit_day` and `edit_count` are written in the same save as the edit: a refused save (`pending_cap`, `version_pending`) leaves both unchanged → new edit_day / edit_count
- [x] No op only for pending rows: the same unchanged save is a no op when pending and a counted resend when rejected → is it a no op
- [x] A no op returns the stored row: the `updated_at` the save returns equals the one already stored → returned id, status, updated_at
- [x] Message text comes from `errorEditCap`, `errorEditDailyCap`, and the reworded `errorDailyCap` in `apps/web/messages/*.json` and `apps/mobile/src/i18n/locales/*.json` → form text

## Acceptance-criteria coverage
- AC-1 … UI steps 1, 3, 4 · commands 1, 2 · value sourcing 1, 3
- AC-2 … UI step 2 · command 1
- AC-3 … UI steps 5, 6 · command 2 · value sourcing 4
- AC-4 … UI step 7 · command 2 · value sourcing 5
- AC-5 … UI steps 9, 10 · command 2 · value sourcing 6
- AC-6 … UI steps 8, 9 · command 2 · value sourcing 7, 8
- AC-7 … command 3
- AC-8 … UI steps 3, 5, 7, 11, 12 · command 4 · value sourcing 9
- AC-9 … UI step 13 · commands 1, 2, 5
