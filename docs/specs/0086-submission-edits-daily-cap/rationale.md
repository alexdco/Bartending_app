# 0086. Separate submission edits from the daily new recipe cap: rationale

## Context

Spec 0064 lets signed in users submit recipes into a private review queue. `save_recipe_submission` enforces two limits under a per user advisory lock (a database lock that makes concurrent saves by the same user wait their turn): at most 5 pending submissions, and at most 10 saves that enter pending per UTC day, counted in `recipe_submission_usage`. Spec 0064 AC-6 made edits count toward the 10 on purpose. `recipe_submissions_lifecycle_check.sql` proves it ("AC-6 resubmit counts toward the daily limit").

In practice this means an author who fixes a typo ten times in a day can't send a new recipe until UTC midnight, which is the opposite of what the cap exists for (F-08, scope feature 88). The cap was really standing in for two separate costs. One is new work in your review queue, and the pending cap of 5 already bounds that. The other is screening spend: a new row and every counted edit each make the screening triggers ask Claude Haiku to check the submission, out of a global budget of 300 checks per UTC day (`recipe_screening_daily_total`). Past 300, everyone's submissions get marked `skipped` and reach you unscreened. Today the 10 a day cap holds one user to 10 screenings a day.

So any change has to keep screening spend per user bounded. Without a limit, one author with 5 pending rows could edit them all day and drain the shared budget. Withdraw then recreate makes this worse: withdrawing deletes the row, so anything tracked only on the row resets, and each recreated row gets a fresh screening of its own.

The change touches only the backend function, its checks, and shared error copy that both apps already render through `packages/shared/src/submissions/messages.ts`. No screen layout changes.

## Options considered

### Option 1: Keep one shared counter and record why

Edits keep counting toward the 10. The spec records the reasoning: each edit costs a screening call and puts the submission back in the queue.

**Pros**:
- No code change. The current checks already prove it.
- One number to explain to authors.

**Cons**:
- A typo fix still blocks new recipes, which is the bug the scope row reports.
- It bounds screening spend by accident, through a rule aimed at something else.

### Option 2: One shared counter with a higher cap

Raise 10 to something like 20, still counting edits and new rows together.

**Pros**:
- A one number migration.
- Fewer authors hit the wall.

**Cons**:
- A heavy editor can still crowd out new submissions. The coupling stays, the threshold just moves.
- It doubles the most a user can create in a day, which you didn't ask for.

### Option 3: Split the counts, per user edit budget only

New rows count toward the 10, and edits draw only from one per user daily budget kept beside it in `recipe_submission_usage`.

**Pros**:
- Bounds screening spend per user directly, reusing a table that is already cleaned up daily.

**Cons**:
- Edits on one recipe use up the edits on another, with nothing protecting a single submission from many resaves.

### Option 4: Split the counts, per submission limit on the row

New rows count toward the 10. Each submission carries its own `edit_day` and `edit_count` and allows 5 counted edits per UTC day. Unchanged saves are no ops.

**Pros**:
- Matches the scope's own suggestion and how authors think ("this recipe").
- Read and written under the row lock the save already takes.

**Cons**:
- On its own it leaks through withdraw then recreate: each new row gets 1 screening plus 5 edits, so one user could cause up to 60 screenings a day, and five users could drain the global 300.

## Rationale

The daily cap was doing two jobs. Queue size is already bounded by the pending cap of 5, so the cap's remaining job for edits was screening spend. Splitting the counts lets the daily cap mean what its name says, and gives screening spend rules of its own. The per submission limit is the one authors feel ("this recipe, 5 times today"), and it stops one submission from soaking up resaves. The per user backstop closes the withdraw then recreate leak that a row level count can't see. With 10 new rows and 20 edits, one user tops out at 30 screenings a day, so ten determined users are needed to drain the global 300, against five with no backstop. That is looser than today's 10 per user, a trade made on purpose so editing stops blocking creating.

The no op rule matters for cost and for retries. Double clicks, an idle resave, or a client retry after a timeout would otherwise each burn a screening and an edit. Because a successful save leaves the row pending with the same fields, a retried create, a retried edit, and even a retried rejected resubmit all become no ops, so nothing is charged twice. A rejected row is never a no op on its own: saving it unchanged is a real "please look again". A no op also never screens again. That means an unchanged resave can't revive a `skipped` or `error` check; the cron retry and your review cover those.

Settled while writing (you didn't need to weigh in):
- **The order of the edit path**: blocked, then ownership, then validation, then the display name requirement check, then pending cap, then the no op test (apply any first display name and return), then the edit caps, then `apply_display_name`, then the update. The edit caps run before the display name write so a capped save does no wasted work (it would roll back anyway). Runner up: caps before validation, which would hide field errors behind a cap error.
- **How the no op compares**: one row comparison, `(v_name, v_ingredients, v_instructions, v_glass, p_alcoholic_status, v_note, p_photo_path) is not distinct from (existing.name, existing.ingredients, existing.instructions, existing.glass, existing.alcoholic_status, existing.note, existing.photo_path)`, always against the normalized `v_*` values, never the raw `p_*`. `is not distinct from` treats two nulls as equal, and jsonb equality ignores key order. Any new photo path (a fresh random suffix) or a removed photo is a change. A row stored under an older normalizer may count as changed once, which is harmless. Runner up: compare raw inputs, which would count whitespace only changes.
- **Where the no op returns**: through the function's existing final `return query select s.id, s.status, s.updated_at … where s.id = p_id`, not a row built by hand. Runner up: a separate return, which risks drifting from the declared type.
- **The no op still applies a supplied first display name**: it rarely happens, and dropping the name would surprise the author. `apply_display_name` writes a different table, so `updated_at` stays unchanged. Runner up: treat it as a counted edit, which wastes a screening.
- **Counting**: `used := case when existing.edit_day = today then existing.edit_count else 0 end`, so a day that isn't today (past or, impossibly, future) counts as 0. The function never writes more than `used + 1 ≤ 5`, so the check constraint can't trip from the function. The per user count is read from the same usage row and increments through `insert … on conflict (user_id, day) do update set edit_count = u.edit_count + 1`, inserted with `count = 0` when the row is new.
- **Check constraints match the limits** (0 to 5 on the row, 0 to 20 on usage): the database enforces the rule as well as the function. Runner up: `>= 0` only, which lets the two drift.
- **No backfill**: today's usage rows already include edits in `count`. They stop mattering at the next UTC midnight.
- **`today` is computed before the lock wait**, as it is today. A save that waits across UTC midnight uses the earlier day. That's harmless, so it stays.

