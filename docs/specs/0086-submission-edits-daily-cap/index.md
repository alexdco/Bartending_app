# 0086. Separate submission edits from the daily new recipe cap

**Date**: 2026-12-20
**Status**: In Progress

## Summary

Today every save of a submitted recipe, even a typo fix, uses one of the author's 10 daily submission slots, so a few edits can block a brand new recipe. From now on only a save that creates a new submission counts toward that cap of 10 a day. Edits get their own limits instead: 5 per submission per UTC day, with a backstop of 20 per user per UTC day. A save that changes nothing counts nothing and screens nothing. This amends spec 0064's AC-5 and AC-6, and the whole change lives in `save_recipe_submission` (the Postgres function every save goes through) plus three error messages.

## Requirements

**User stories**:
- As an author, I want to fix a typo in my pending recipe without losing my chance to submit a new one today.
- As the admin, I want screening spend to stay bounded per author, so one heavy editor can't push everyone else's submissions into `skipped`.

**Acceptance criteria** (the contract, each criterion is IDed and independently checkable):
- **AC-1**: Only a save that creates a new `recipe_submissions` row adds 1 to `recipe_submission_usage.count` for the author and UTC day. The 11th creating save in one UTC day fails with `daily_cap` and writes nothing. A creating save that fails for any other reason (`version_pending`, `invalid_*`) uses no slot. Withdrawing a submission never lowers that day's count, so withdraw then recreate uses a new slot.
- **AC-2**: A save that edits an existing submission (pending to pending, or rejected to pending) never reads or changes `recipe_submission_usage.count`. It succeeds even when that count is already 10.
- **AC-3**: Each submission allows 5 counted edits per UTC day, tracked in `recipe_submissions.edit_day` and `edit_count`. The 6th counted edit of the same submission on the same UTC day fails with `edit_cap` and writes nothing. On any other UTC day the first counted edit sets `edit_day` to today and `edit_count` to 1.
- **AC-4**: Each author allows 20 counted edits per UTC day across all their submissions, tracked in `recipe_submission_usage.edit_count`. The 21st fails with `edit_daily_cap` and writes nothing. Withdrawing never lowers it.
- **AC-5**: Editing and sending a rejected submission again is a counted edit (AC-3, AC-4) and never uses the daily new cap. The 0064 pending cap still applies (`pending_cap` if the author already has 5 other pending), and so does spec 0083's `version_pending`. Either failure leaves both edit counts unchanged.
- **AC-6**: A save of a `pending` submission whose normalized fields all equal the stored row (name, ingredients after `normalize_recipe_submission_ingredients`, instructions, glass, alcoholic status, note, photo path, with empty values equal to empty) is a no op. It returns the stored `id`, `status`, and `updated_at`, counts nothing, starts no screening (even if the earlier result was `skipped` or `error`), and leaves `submitted_at` and `updated_at` unchanged. A supplied first display name is still applied. A `rejected` submission is never a no op: saving it always sends it again.
- **AC-7**: Two concurrent counted edits of a submission at `edit_count = 4` on the same UTC day yield exactly one success and one `edit_cap`.
- **AC-8**: On web and mobile, in all 9 locales, `edit_cap` shows "You've edited this recipe 5 times today. Try again tomorrow.", `edit_daily_cap` shows "You've made 20 edits today. Try again tomorrow.", and `daily_cap` shows "You've sent 10 new recipes today. Try again tomorrow. You can still edit the ones you've sent." The other 8 locales are translated during `/develop`. The form shows no remaining edits counter.
- **AC-9**: Every other spec 0064 save rule holds unchanged: the `anonymous`, `blocked`, `not_editable`, `invalid_*`, `display_name_required`, `pending_cap`, and `version_pending` checks, locale never changing on edit, and a counted edit resetting screening, clearing the rejection reason, and setting a new `submitted_at`. Admin approve and reject never touch `edit_day` or `edit_count`.

## Decision

**Chosen option**: Option 4 with Option 3 as a backstop: a per submission limit of 5 on the row, plus a per user limit of 20 in `recipe_submission_usage`

`save_recipe_submission` counts only creating saves toward the daily new cap of 10, limits counted edits to 5 per submission and 20 per user per UTC day, and treats an unchanged save of a pending submission as a no op.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

| Entity | Change | Type | Null | Rule |
|---|---|---|---|---|
| `recipe_submissions` | add `edit_day` | date | yes | UTC day of the last counted edit, null until the first one |
| `recipe_submissions` | add `edit_count` | int | no, default 0 | counted edits on `edit_day`, `check (edit_count between 0 and 5)` |
| `recipe_submission_usage` | add `edit_count` | int | no, default 0 | counted edits by the user that UTC day, `check (edit_count between 0 and 20)` |
| `recipe_submission_usage` | `count` keeps its name | int | no | from now on, new submissions only |

Relationships are unchanged: user 1:N submissions, user 1:N usage rows. Constant defaults make the column adds metadata only, so no table rewrite. Neither new submission column is in the `recipe_submissions_touch_updated_at` column list, so counting an edit never moves `updated_at` (the spec 0064 AC-14 concurrency token) by itself. A counted edit still moves it through `submitted_at`. `cleanup-recipe-submissions` already deletes usage rows older than 7 days, so the new column needs no cleanup of its own.

**State transitions**: unchanged from spec 0064. pending to pending and rejected to pending (author save) are now counted edits. pending to pending with nothing changed is a no op and writes nothing to `recipe_submissions`.

**API surface**:

| Action | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `save_recipe_submission` | Postgres fn, security definer, same 11 argument signature (`create or replace`) | unchanged from 0064 and 0083 | `{ id, status, updated_at }` (on a no op, the stored values) | signed in, not anonymous | as before, plus `edit_cap` and `edit_daily_cap`. `daily_cap` now only on create |
| `SubmissionError` union in `packages/shared/src/submissions/errors.ts` | shared type | adds `"edit_cap"`, `"edit_daily_cap"` | | | |
| `submissionSaveMessage` in `packages/shared/src/submissions/messages.ts` | shared pure fn | `edit_cap`, `edit_daily_cap` | `{ key: "errorEditCap" }`, `{ key: "errorEditDailyCap" }` | | |

The fetch functions don't change: no remaining edits counter (AC-8).

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| save | create or edit | `found` after `select … for update` on `p_id` (existing `is_edit`) |
| save | today | `(now() at time zone 'utc')::date` (existing `today`) |
| save, create | daily new count | `recipe_submission_usage.count` for (`auth.uid()`, today), checked against 10, incremented on success, all inside `if not is_edit` |
| save, edit | submission edits used today | `existing.edit_count` when `existing.edit_day = today`, else 0 |
| save, edit | user edits used today | `recipe_submission_usage.edit_count` for (`auth.uid()`, today), else 0 |
| save, edit | new `edit_day` / `edit_count` | `today` / submission edits used + 1, in the same `update` as the edit |
| save, edit | is it a no op | `existing.status = 'pending'` and the row comparison in Rationale |
| save, no op | returned `id`, `status`, `updated_at` | the stored row via the existing final `return query` |
| form | `edit_cap`, `edit_daily_cap` text | `errorEditCap`, `errorEditDailyCap` keys in `apps/web/messages/*.json` and `apps/mobile/src/i18n/locales/*.json` |
| form | `daily_cap` text | the existing `errorDailyCap` key, reworded in the same 18 files |

**Key invariants**:
1. `recipe_submission_usage.count` changes only on a successful creating save (AC-1, AC-2).
2. A counted edit, its row `edit_count` increment, and its usage `edit_count` increment commit together or not at all. Any raise (`edit_cap`, `edit_daily_cap`, `pending_cap`, `version_pending`) rolls back every write (AC-3, AC-4, AC-5).
3. Both edit caps are read under the per user advisory lock, which is taken before the row lock, so concurrent edits can't both pass (AC-7).
4. A no op performs no `update` on `recipe_submissions`, so the screening trigger (`when new.submitted_at is distinct from old.submitted_at`) can't fire (AC-6).
5. The database enforces `edit_count` 0 to 5 on submissions and 0 to 20 on usage, matching the function.

**Security model**: unchanged. The function stays security definer with the same grants (authenticated and service_role, revoked from public and anon). The new columns aren't returned to authors (both author fetch functions list their columns) and add no policy. Rate limits after this change: 5 pending, 10 new submissions per user per UTC day, 5 counted edits per submission and 20 per user per UTC day, 300 screenings per UTC day globally. Worst case per user: 30 screenings a day.

**Configuration required**: none.

**Critical test scenarios** (in `supabase/tests/recipe_submissions_check.sql` and `recipe_submissions_lifecycle_check.sql`):
- Done when: with `count` forced to 10, an edit of an existing pending submission returns `ok`, and a save with a new id returns `daily_cap`. Verifies **AC-1**, **AC-2**.
- A create that fails `version_pending` leaves `count` unchanged. Verifies **AC-1**.
- Five changed edits succeed, a sixth returns `edit_cap`, and `count` is unchanged throughout. With `edit_day` set to yesterday, the next edit returns `ok` with `edit_count = 1`. Verifies **AC-2**, **AC-3**.
- With usage `edit_count = 20`, an edit of a submission with edits left returns `edit_daily_cap` and changes nothing. Verifies **AC-4**.
- A rejected resubmit leaves `count` unchanged and sets both edit counts up by 1 (replaces the old "resubmit counts toward the daily limit" check). A rejected resubmit at 5 other pending returns `pending_cap`, and one whose version already has a pending row returns `version_pending`, both with edit counts unchanged. Verifies **AC-5**.
- An unchanged save of a pending row with empty glass, note, and photo returns `ok`, with `edit_count`, `submitted_at`, `updated_at`, and `text_screening` unchanged. The same unchanged save of a rejected row moves it to pending and counts an edit. Verifies **AC-6**.
- Two concurrent edits at `edit_count = 4` give one `ok` and one `edit_cap`, in the style of the existing concurrent pending cap check. Verifies **AC-7**.
- The existing 0064 cap, block, locale, ownership, and admin approve and reject checks still pass, and approve and reject leave `edit_count` unchanged. Verifies **AC-9**.
- `messages.test.ts` maps both new codes, and `errors.test.ts` lists them. Verifies **AC-8**.

## Build plan

Tracer Bullet: this is one thin rule change, so a single end to end slice covers it. The database rule and its checks come first because they are the contract, then the shared mapping, then the copy both apps already render.

1. Migration `supabase/migrations/<timestamp>_submission_edit_cap.sql`: add the three columns with their checks, and `create or replace` `save_recipe_submission` with the same signature. Move `used_today`, the daily cap check, and the `count` upsert inside `if not is_edit`. Add the no op return and both edit caps on the edit path, write `edit_day` and `edit_count` in the edit `update`, upsert usage `edit_count`, and keep the grants. Add `supabase/rollbacks/<timestamp>_submission_edit_cap_down.sql`: first `create or replace` the 20261205140000 function body (its own rollback file holds the earlier body as a template), then drop the three columns. After a rollback, edits count toward the 10 again, and usage rows written in the meantime undercount for the rest of that day, which is harmless. You apply it by hand in the SQL editor. Regenerate `packages/shared/src/database.types.ts`. Satisfies **AC-1** to **AC-7**, **AC-9**.
2. Update the checks with the scenarios above. In `recipe_submissions_lifecycle_check.sql`, replace the resubmit counting check. Run both on the live project. Satisfies **AC-1** to **AC-7**, **AC-9**.
3. Shared: add both codes to the error union in `errors.ts` and map them in `messages.ts`, with the tests beside them. Satisfies **AC-8**.
4. Copy: add `errorEditCap` and `errorEditDailyCap`, and reword `errorDailyCap`, in the 9 `apps/web/messages/*.json` and 9 `apps/mobile/src/i18n/locales/*.json` files, translating the 8 locales that aren't English. Check once on web that a 6th edit shows the new message. Satisfies **AC-8**.
5. Amend spec 0064: reword AC-5 and AC-6 and its daily count value sourcing row to point here (an /architect edit, done when this spec is confirmed). Satisfies **AC-1**, **AC-2**.

## Consequences

**Positive**:
- A typo fix never blocks a new recipe. The daily cap now means "new recipes per day".
- Screening spend per user has an explicit, documented ceiling (30 a day) instead of an accidental one.
- Double saves and client retries cost nothing.

**Negative / tradeoffs**:
- The worst case per user rises from 10 screenings a day to 30. The global 300 now holds against about 10 determined users, not 30.
- Four limits to explain instead of two, and three strings in 18 locale files.
- The limits are coupled to check constraints and copy, so changing 5, 10, or 20 later means a migration plus 18 locale strings, not a config change.
- An unchanged resave no longer revives a `skipped` screening. Those wait for the cron retry or your review.

**Neutral**:
- Usage rows written before the change still include edits in `count` until UTC midnight. No backfill.
- `cleanup-recipe-submissions` is unchanged and already ages out usage rows.

## Follow-up

- [ ] If `recipe_screening_daily_total` starts reaching 300 on real traffic, lower the per user backstop of 20 before touching the per submission limit.
