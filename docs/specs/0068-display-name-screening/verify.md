# Verify: display name screening · spec 0068 · updated 2026-11-29
_Steps derived from spec 0068 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Milestone 2 (owner and admin surfaces) so far; later milestones append._

## UI / manual
- [ ] Sign in as a linked account on web, open `/account`, set the name to "Lime Wedge" and save → the field shows "Lime Wedge" with "Checking your new name…" under it → AC-11, AC-1
- [ ] Stay on `/account` while screening allows it → within about a minute the status line goes away with no reload, and a guest sees "Lime Wedge" on that person's comment → AC-2, AC-11
- [ ] With screening held pending (for example the cap at 0), keep `/account` open for 2 minutes → "This can take a few minutes." appears and polling stops (the network tab shows no more `get_my_display_name` calls) → AC-11
- [ ] Set a name that screening flags → `/account` shows "This name wasn't approved. Please choose another." and never the model's note; guests still see the previous name → AC-11, AC-3
- [ ] Type a name with a zero width space and save → "Names can't include hidden or control characters." and no request is sent → AC-8
- [ ] As an admin, with a flagged name present, open `/admin/comments?tab=review` → a Names group sits above the comments, with label "Flagged", the new name, the public name, and the screening note → AC-3
- [ ] Check the admin nav badge before and after a name is flagged → the count rises by one and links to the Needs review tab → AC-3
- [ ] Click Approve on a flagged name → the row leaves the group, the badge drops by one, and a guest sees the new name → AC-4
- [ ] Click Reset, then confirm, on a flagged name → the row leaves the group, the person shows with no name publicly, and they can set a new name straight away on `/account` → AC-4
- [ ] Load the queue, then have the person replace or clear their flagged name, then click Approve on the old row → "This person changed their name since the list loaded, so nothing changed." and nothing is published → AC-4
- [ ] A pending candidate submitted more than 6 hours ago (seed `submitted_at` back) → listed under "Not screened" after the flagged rows, with its failed checks count; Approve works on it → AC-10
- [ ] A pending backfill row (candidate equals the approved name) older than 6 hours → labelled "Not screened · Existing name", and the name stays visible publicly → AC-12
- [ ] Switch the locale to each of the 9 locales on `/account` and the Names group → every new string is translated, none show a raw key → AC-11, AC-3

## Commands
- [ ] Paste `supabase/tests/display_name_admin_review_check.sql` into the dashboard SQL editor → every line in the raised report reads PASS → AC-3, AC-4, AC-10, AC-12
- [ ] `pnpm --filter @bartendingapp/shared typecheck && pnpm --filter web typecheck && pnpm --filter mobile typecheck` → no errors
- [ ] `npx vitest run packages/shared/src/adminDisplayNameReview.test.ts apps/web/src/i18n` → all pass

## Value sourcing
- [ ] The Names row "Public name" equals that user's `user_preferences.display_name`; "New name" equals `user_display_name_moderation.pending_display_name` → AC-3
- [ ] Approve and Reset send the row's `submitted_at` as the version token; changing the candidate in between changes `submitted_at`, so the old token returns `stale` → AC-4
- [ ] The badge equals comment candidates plus `admin_display_name_review_candidates()` rows, the same rows the Names queue lists → AC-3
- [ ] The account page status comes from `get_my_display_name().status` (`pending` or `flagged`), never from the save response alone → AC-11

## Known gap (owed to /architect before the backfill, task 9)
- [ ] A *flagged* backfill row is not labelled "Existing name": flagging nulls the approved name, so the rule "candidate equals the approved name" no longer matches → AC-12

## Acceptance-criteria coverage
- AC-3 … Names group, badge, check file · AC-4 … Approve, Reset, stale · AC-10 … Not screened rows · AC-11 … account status lines and poll window · AC-12 … pending backfill label (flagged label owed) · AC-8 … client character message
