# 0068. Screen display names before they go public

**Date**: 2026-11-29
**Status**: In Progress

## Summary

Display names show publicly on comments and as the "Submitted by" credit on community recipes, but today they are only length checked. With this spec, a new or changed name waits as a *candidate* (a name not yet shown to anyone else) until Claude Haiku screens it. Meanwhile everyone else keeps seeing the previous approved name, or "Community member" if there is none. A flagged name, or one that still isn't screened after 6 hours, goes to the admin Needs review tab. Renames are limited to one per day, and the name on every public surface finally becomes visible to other people (it is hidden by a row level security bug today).

## Rationale

Reasoning, options, and the current state audit: see [rationale.md](rationale.md).

## Requirements

**User stories**:
- As a signed in person, I want to choose a display name and see whether it was accepted, so that my comments and recipes carry a name I picked.
- As a reader, I want names on comments and recipe credits to be free of slurs, impersonation, and spam, so that the community feels safe.
- As an admin, I want flagged names in the same review queue as flagged comments and photos, so that I moderate in one place.

**Acceptance criteria**:
- **AC-1**: Setting a name through `set_display_name` stores it as the candidate (status `pending`). No one else sees it until screening clears it: they see the previous approved name, or "Community member" when there is none.
- **AC-2**: A name that screening allows becomes the public name (`user_preferences.display_name`) on comments, recipe credits, the Blocked people list, and the admin lists, normally within a minute, without the owner doing anything else.
- **AC-3**: A name that screening flags (hate, slurs, harassment, sexual content, staff or app impersonation, contact details or links) never becomes public. It appears in a Names group at the top of the Needs review tab on `/admin/comments` and is counted in the admin nav badge.
- **AC-4**: In the Names group, **Approve** publishes the candidate and counts as that person's rename for the day. **Reset** clears both the candidate and the approved name, so the person shows as "Community member", and it clears their rename limits so they can set a new name straight away. Either action on a candidate the person has since replaced or cancelled returns `stale` and changes nothing.
- **AC-5**: A person can make one counted rename per rolling 24 hours. Three things don't count: setting a first name, one later rename after a first name, and replacing their own candidate while it is still pending or flagged. A blocked attempt raises `rename_too_soon` with the time a rename is next allowed.
- **AC-6**: No more than 3 flagged attempts and no more than 5 candidates of any kind per rolling 24 hour window. Past either, `rename_too_soon` is raised until the window ends.
- **AC-7**: Clearing the name (empty input) takes effect at once with no screening: the approved name and any candidate are removed, and "Community member" shows. Clearing doesn't use up a rename and doesn't reset the limit either. Setting the name back to the current approved name cancels any candidate.
- **AC-8**: The server rejects, with `invalid_display_name`, a name that is empty after trimming, longer than 50 characters after NFC normalization (rewriting Unicode into one standard form), or that contains control, zero width, or bidi override characters. Every script is otherwise allowed.
- **AC-9**: Anonymous sessions can't set a name (`anonymous_not_allowed`). Clients can no longer write `user_preferences.display_name` directly, so `set_display_name` and `save_recipe_submission` (which share one internal helper) are the only ways a name changes.
- **AC-10**: A screening failure (model error, timeout, unreadable answer) or a reached daily cap (300 per UTC day by default) leaves the candidate pending and unpublished, retried on every sweep. A candidate still unscreened 6 hours after it was submitted also appears in the Names group, marked "Not screened". This fails closed: an unscreened name is never shown.
- **AC-11**: On their own account page (web and mobile), the owner sees their candidate with "Checking your new name…" while it is pending, and "This can take a few minutes" once the page stops polling. A flagged candidate shows "This name wasn't approved. Please choose another." The owner never sees the model's note.
- **AC-12**: Every existing name is screened once (a backfill). It stays visible while it waits, including while it is retried or held as "Not screened". If screening flags it, it is hidden at once ("Community member") and goes to the Names group labelled "Existing name".
- **AC-13**: Whenever a person has no approved name, comments, recipe credits, and the Blocked people list show "Community member" (localized in all 9 locales), replacing "Anonymous" on comments.
- **AC-14**: Guests and signed in people can read other people's approved names, and only approved names. Candidates, statuses, and notes are never readable through any public path.

## Decision

**Chosen option**: Option 1, fix in place: `user_preferences.display_name` stays the one approved, public value. A new 1:1 side table, `user_display_name_moderation`, holds the candidate and its screening state, with no client grants. The only write path is a security definer RPC, screening runs in a `screen-display-name` Edge Function cloned from the `screen-recipe-submission` claim, lease, and record pattern, and failures fail closed by retrying.

Public names are read through a new security definer function, `get_display_names`, which replaces the broken `user_display_names` view.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Feature design

### Data model

**`user_preferences`** (existing): unchanged columns. `display_name` keeps its check (trimmed, 1 to 50) and now means "the approved public name". The only change is grants: `revoke insert (display_name), update (display_name) on public.user_preferences from authenticated`. The existing grants are column level, so this column level revoke takes effect and the other columns (`user_id`, `theme`, `bartender_mode_enabled`, `locale`) keep their insert and update grants. Theme, locale, and bartender mode upserts keep working. Select is unchanged.

**`user_display_name_moderation`** (new, 1:1 with users, created on first use):

| Column | Type | Null | Notes |
|---|---|---|---|
| `user_id` | uuid PK, FK `auth.users(id) on delete cascade` | no | |
| `pending_display_name` | text, check trimmed and 1 to 50 | yes | The candidate |
| `status` | `public.moderation_status` | yes | `null` (no candidate), `pending`, or `flagged`. Never `approved` |
| `flag_note` | text ≤300 | yes | Model's reason, admin only |
| `submitted_at` | timestamptz | yes | Version token, set on every new candidate, nulled when the candidate is cleared |
| `screening_attempts` | smallint default 0 | no | Failed attempts on the current candidate (for the admin label and logs) |
| `claimed_at` | timestamptz | yes | 3 minute screening lease |
| `changed_at` | timestamptz | yes | Time of the last counted rename (AC-5) |
| `first_rename_used` | boolean default false | no | Whether the one free rename after a first name has been used |
| `flagged_count` | smallint default 0 | no | Flagged attempts in the current flag window |
| `flag_window_started_at` | timestamptz | yes | |
| `candidate_count` | smallint default 0 | no | Candidates submitted in the current candidate window |
| `candidate_window_started_at` | timestamptz | yes | |
| `updated_at` | timestamptz default now() | no | `set_updated_at` trigger |

Checks: `(pending_display_name is null) = (status is null)`, `(status is null) = (submitted_at is null)`, `status <> 'approved'`. Partial index `on (submitted_at) where status is not null`, used by the sweep and the queue. RLS is on, with no policies and no grants to `anon` or `authenticated`, so it is read and written only by security definer functions and `service_role`.

**`display_name_screening_daily_total`** (new): `day date primary key`, `count integer not null default 0 check (count >= 0)`. RLS on, service role only. It is a separate budget from recipe screening.

**Backfill row**: a candidate equal to the approved name (`pending_display_name = user_preferences.display_name`). Every function that needs this fact derives it at the moment it acts (it is never passed in or stored).

There are no history tables, and duplicate names across users are allowed.

### State transitions (the candidate)

```
(none) --set_display_name(new)--> pending
pending --verdict allow / admin Approve--> (none); display_name := candidate
pending --verdict flag--> flagged  (a backfill row also sets display_name := null)
pending --failure or cap skip--> pending  (attempts+1 on failure, lease released, retried next sweep)
pending (submitted_at older than 6h) --shown in the queue as "Not screened"; it stays pending, so Approve or Reset still apply
flagged --admin Approve--> (none); display_name := candidate
pending|flagged --set_display_name(other new)--> pending (new submitted_at)
pending|flagged --set_display_name(current approved name)--> (none) (cancelled)
any --set_display_name('') clear--> (none); display_name := null
any --admin Reset--> (none); display_name := null; limits cleared
```

"(none)" always means `pending_display_name`, `status`, `flag_note`, `submitted_at`, and `claimed_at` are null and `screening_attempts = 0`. Nulling `submitted_at` makes every in flight verdict and admin action for the old candidate stale.

### The shared write helper: `apply_display_name(p_user_id uuid, p_name text)`

This is internal, security definer, and not granted to any client. `set_display_name` (with `auth.uid()`) and `save_recipe_submission` both call it. Steps, in order, all inside one transaction with the moderation row locked (`insert … on conflict do nothing`, then `select … for update`):

1. **Normalize**: `normalize(btrim(p_name), NFC)`. If it contains a character in `[\x00-\x1F\x7F-\x9F​-‏‪-‮⁠-⁤⁦-⁩﻿]` or is over 50 characters, raise `invalid_display_name`. An empty result takes the **clear** path.
2. **Clear**: if there is no approved name and no candidate, return `unchanged`. Otherwise set `display_name = null`, clear the candidate (as "(none)" above), and return `cleared`. Limit columns are untouched.
3. **No ops**: if the name equals the candidate, return `unchanged`. If it equals the approved name, then with a candidate present clear it and return `cancelled`, and with none return `unchanged`. None of these touch the limits.
4. **Window caps** (rolling, a window older than 24h counts as empty):
   - If `candidate_count >= 5` in the current candidate window, raise `rename_too_soon` (`retry_at = candidate_window_started_at + 24h`).
   - If `flagged_count >= 3` in the current flag window, raise `rename_too_soon` (`retry_at = flag_window_started_at + 24h`).
5. **Counted check**. It is free (not counted, and `changed_at` is untouched) when any of these hold:
   - (a) a candidate already exists (replacing your own pending or flagged candidate);
   - (b) there is no approved name and `changed_at is null` (a first name);
   - (c) `first_rename_used = false` and `changed_at is null` (the one free rename after a first name). It sets `first_rename_used = true`.

   Otherwise, if `changed_at > now() - 24h`, raise `rename_too_soon` (`retry_at = changed_at + 24h`). If not, it is counted: set `changed_at = now()`.
6. **Accept**: write the candidate, set `status = 'pending'` and `submitted_at = now()`, reset attempts, and null the lease and note. Bump the candidate window (start it, or `+1`). Return `pending`.

All errors are raised as `P0001` with the code in `message`. `rename_too_soon` carries the ISO `retry_at` in `detail`. This matches the existing submission RPCs.

**`save_recipe_submission` changes**: it requires `p_display_name` only when the user has neither an approved name nor a candidate. Otherwise it ignores `p_display_name` and never renames. When it is required, it calls `apply_display_name`, whose errors propagate (`invalid_display_name`, `rename_too_soon` can't happen on a first name, `anonymous_not_allowed` is already blocked by the submission rules). `needs_display_name` in the submission state RPC becomes `display_name is null and no candidate exists`. A recipe approved while its author's name is still pending shows "Submitted by a community member" until the name clears, then the credit updates live.

### Verdict recording: `record_display_name_screening(p_user_id, p_submitted_at, p_outcome, p_note)`

Service role only. Returns the new status, or null when the row's `submitted_at` no longer matches, or its status isn't `pending` (a stale result, which the Edge Function treats as a quiet no op with nothing sent to Sentry).

- `allowed`: `display_name := candidate` and clear the candidate. `changed_at` is unchanged.
- `flagged`: `status = 'flagged'`, `flag_note = left(p_note, 300)`, lease released. For a backfill row (derived here, at record time) also set `display_name = null`. Refund the rename by setting `changed_at = null` **only if** this candidate was counted (it was counted if `changed_at >= submitted_at - 1 second`). Bump the flag window.
- `failed`: `screening_attempts + 1`, lease released, still pending.
- `skipped` (cap reached): lease released, still pending, attempts unchanged.

### Admin actions

- `admin_approve_display_name(p_user_id, p_submitted_at)`: needs status `pending` or `flagged` with a matching `submitted_at`, else returns `stale`. Sets `display_name := candidate`, clears the candidate and lease, and sets `changed_at = now()`. Returns `approved`.
- `admin_reset_display_name(p_user_id, p_submitted_at)`: same stale guard. Sets `display_name = null`, clears the candidate, and nulls `changed_at`, both windows, and both counts, and sets `first_rename_used = false`. Returns `reset`.
- `admin_display_name_review_queue()`: rows where `status = 'flagged'`, or `status = 'pending'` with `submitted_at < now() - 6h`. Each row returns `user_id, approved_name, candidate, is_existing_name (backfill), status, label ('flagged'|'not_screened'), flag_note, screening_attempts, submitted_at`. Order is flagged first, then not screened, oldest first, 50 per page with a cursor on `(label, submitted_at, user_id)`.
- `admin_review_count()` (existing) adds the count of those same rows. Both read from one shared candidates function, so the badge matches the list (the same pattern as `admin_review_candidates`).

All four check `is_current_user_admin()` first and raise `forbidden` otherwise.

### API surface

| Name | Kind | Inputs | Outputs | Auth | Key errors (P0001 message) |
|---|---|---|---|---|---|
| `set_display_name` | RPC, security definer | `p_name text` (empty or null means clear) | `jsonb { status: 'pending'\|'cleared'\|'cancelled'\|'unchanged', display_name, pending_display_name }` | `authenticated`, and `coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false` | `invalid_display_name`, `rename_too_soon` (detail `retry_at`), `anonymous_not_allowed` |
| `get_my_display_name` | RPC, security definer, stable | none | `jsonb { display_name, pending_display_name, status: 'pending'\|'flagged'\|null, next_rename_at }` (`next_rename_at` is the latest of the three limits, or null when a rename is allowed now) | `authenticated` | none |
| `get_display_names` | RPC, security definer, stable | `p_user_ids uuid[]` (≤200) | `table (user_id, display_name)`, approved names only, rows only for users who have one | `anon`, `authenticated` | `invalid_input` (over 200) |
| `claim_pending_display_names` | RPC | `p_user_id uuid default null`, `p_limit int default 20` | `user_id, submitted_at, candidate` | `service_role` | none |
| `reserve_display_name_screening` | RPC | `p_cap int default 300` | boolean | `service_role` | none |
| `record_display_name_screening` | RPC | see above | status text or null | `service_role` | `invalid_input` |
| `admin_display_name_review_queue` | RPC | cursor (`p_cursor_label, p_cursor_submitted_at, p_cursor_user_id`), `p_limit` default 50 | `jsonb { rows, next_cursor }` | admin | `forbidden`, `invalid_input` |
| `admin_approve_display_name` / `admin_reset_display_name` | RPC | `p_user_id, p_submitted_at` | `'approved'\|'reset'\|'stale'` | admin | `forbidden` |
| `admin_review_count` | RPC (changed) | unchanged | adds names | admin | unchanged |
| `screen-display-name` | Edge Function, POST | `{"user_id"}` (trigger) or `{}` (cron sweep) | 200 `{screened, flagged, failed, skipped}` | `sb_secret` key on `apikey`, constant time check | 401 |

Shared client (`packages/shared`), with explicit error returns and never a throw:
- `updateDisplayName(client, raw)` calls `set_display_name` and returns `{ data: { status, displayName, pendingDisplayName } }` or `{ error: { reason } }`. The reasons are `invalid_display_name`, `rename_too_soon` (+ `retryAt: string`), `anonymous_not_allowed`, `no_session`, and `request_failed` (network or any unmapped error, with its message). `unchanged` and `cancelled` are successes, and the UI just shows the returned state.
- `fetchDisplayNameState(client)` calls `get_my_display_name`. `fetchPreferences` keeps returning `displayName`.
- `fetchDisplayNames(client, ids)` calls `get_display_names` in chunks of 200. On error it returns an empty map (everyone shows the fallback) and reports to Sentry. `comments.ts` and `blocks.ts` use it in place of the view.
- `validateDisplayName` mirrors the server rule (NFC, the same rejected characters, 50 limit), so the error shows before the request.
- The submit recipe forms (web and mobile) map the new `rename_too_soon` and `invalid_display_name` reasons from `save_recipe_submission`.

Triggers and jobs:
- `user_display_name_moderation_request_screening`: an after insert trigger (`when new.status = 'pending'`) and an after update trigger (`when new.status = 'pending' and new.submitted_at is distinct from old.submitted_at`), calling `net.http_post` to `screen-display-name` with the Vault `secret_key` on `apikey`. Errors are swallowed, as in `request_recipe_submission_screening`.
- A cron job every 5 minutes POSTs `{}`. The sweep claims up to 20 rows pending for more than 2 minutes whose lease is free, oldest first, with skip locked. A run stops early after 3 consecutive failed model calls (a circuit breaker), so an outage doesn't burn the daily cap in one sweep.

### Edge Function: `screen-display-name`

For each claimed row: `reserve_display_name_screening(cap)`. If false, record `skipped`. Otherwise call Haiku (model from env, `max_tokens` about 200, 15 second timeout) with tool `record_name_verdict` (`verdict: 'allow'|'flag'`, `categories: string[]`, `note: string`), then record `allowed` or `flagged`. Any API error, a timeout, a missing tool call, or a verdict outside the enum is recorded as `failed`, never as allowed. Reserved cap is not refunded on failure.

The prompt rules (not the wording): this is an adult cocktail app, so drink and bar words are normal and playful names like "Negroni Nerd" are fine. Flag hate, slurs, harassment, sexual content, impersonation of staff or the app ("Admin", "Moderator", "Support", "Official", "BartendingApp" and lookalikes), and contact details (emails, phone numbers, URLs, @handles). Leave mild profanity alone. The name goes inside a `<name>` tag as untrusted content, never as instructions. Sentry gets user ids only, never names.

### Value sourcing

| Action | Value | Source |
|---|---|---|
| Comment author label | approved name | `get_display_names(the comment authors' ids)` → `user_preferences.display_name`; null shows the localized "Community member" (AC-13) |
| Recipe credit | approved name | `recipe_submitted_by_name` (existing, unchanged), null shows "Submitted by a community member" |
| Blocked people list | approved name | `get_display_names(blocked ids)` |
| Admin comment list and Needs review | approved name | `admin_review_queue` with the `user_display_names` join replaced by a join on `user_preferences` |
| Admin submissions | approved name | existing submission RPCs (already join `user_preferences`), unchanged |
| Owner status line, candidate, retry time | state | `get_my_display_name` |
| `rename_too_soon` retry time | `retry_at` | derived in `apply_display_name` from the window or `changed_at` + 24h |
| Is the caller anonymous | flag | `coalesce((auth.jwt()->>'is_anonymous')::boolean, false)` |
| Is it a backfill row | flag | derived at record, queue, or approve time: candidate = `user_preferences.display_name` |
| "Not screened" label | label | derived in the queue: `status = 'pending' and submitted_at < now() - 6h` |
| Was the flagged candidate counted (for the refund) | flag | derived: `changed_at >= submitted_at - 1s` |
| Daily cap | cap | env `DISPLAY_NAME_SCREENING_DAILY_CAP`, else 300 |
| Model | id | env `DISPLAY_NAME_SCREENING_MODEL`, else `claude-haiku-5-5` |
| Verdict and note | output | Haiku tool call `record_name_verdict` |
| Version token | `submitted_at` | returned by the claim or the queue row |

### Key invariants

1. `pending_display_name`, `status`, and `submitted_at` are all null or all set, and `approved` is never stored.
2. `user_preferences.display_name` only ever holds a name that screening allowed, an admin approved, or an existing backfill name not yet flagged.
3. No client role can insert or update `user_preferences.display_name`, or read or write `user_display_name_moderation`.
4. A verdict or admin action whose `submitted_at` doesn't match changes nothing. Every path that drops a candidate (clear, cancel, replace, approve, reset) changes or nulls `submitted_at`.
5. Screening and admin actions write only `user_preferences.display_name` plus the moderation row, never other preference columns.
6. Every public read of a name returns only `user_preferences.display_name`.
7. A model failure never results in `allowed`.

### Security model

- **Owner:** reads their own approved name (existing `user_preferences` RLS) and their candidate state through `get_my_display_name` (never the note). Writes only through `set_display_name`, or a first name through `save_recipe_submission`.
- **Everyone (guest or signed in, including anonymous sessions):** reads approved names through `get_display_names`, at most 200 ids per call. Names are public by design once approved, and user ids are random UUIDs only exposed next to content the person posted.
- **Admin:** reads the Names queue with the note, and approves or resets. Each admin function checks `is_current_user_admin()`.
- **Database only:** `screen-display-name` accepts only the secret key, and the claim, reserve, and record functions are granted to `service_role` only. `apply_display_name` is granted to no one (it is called from definer functions).
- **PII:** a display name is data the person chose to publish. Rejected candidates are overwritten or nulled, never kept. Account deletion cascades both rows.

### Configuration required

- `DISPLAY_NAME_SCREENING_DAILY_CAP` (Edge Function env, optional): default 300.
- `DISPLAY_NAME_SCREENING_MODEL` (Edge Function env, optional): default `claude-haiku-5-5`.
- Reuses `ANTHROPIC_API_KEY`, `SENTRY_DSN`, and the Vault `secret_key` (must hold the real `sb_secret` key, set by hand).

### Critical test scenarios

- Happy path: a person sets "Lime Wedge". The owner sees "Checking…", others still see the old name, then after the allow verdict a guest sees "Lime Wedge" on their comment and recipe credit. Verifies **AC-1**, **AC-2**, **AC-11**, **AC-14**.
- Offensive name: a flag verdict leaves the old name public, the name appears in the Names group with the note, the badge count rises, Reset leads to "Community member", and a new name can be set at once. Verifies **AC-3**, **AC-4**, **AC-13**.
- Stale admin action: the person replaces (or cancels) a flagged candidate, then the admin clicks Approve on the old row and gets `stale`, and nothing is published. Verifies **AC-4**.
- Rename limit walk: first name X is free, then rename to Y is free (uses the free rename), then rename to Z is counted, then rename to W within 24h raises `rename_too_soon` with `retry_at`. Replacing a pending Z with Z2 is free. 5 candidates in 24h, then a 6th, is blocked. 3 flags, then a 4th, is blocked. Verifies **AC-5**, **AC-6**.
- Clear: empty input removes the name instantly with no screening call. Clear then set within 24h of a counted rename is still blocked. Setting the approved name while a candidate is pending cancels it. Verifies **AC-7**.
- Characters: a zero width space, a bidi override, 51 characters after NFC, and whitespace only all give `invalid_display_name`, while "José", "さくら", and "Олег" pass. Verifies **AC-8**.
- Permission: an anonymous session gets `anonymous_not_allowed`, a direct `update user_preferences set display_name` as `authenticated` is denied, a theme or locale upsert still works, and `select` on `user_display_name_moderation` as `authenticated` is denied. Verifies **AC-9**, **AC-14**.
- Outage: the model fails, so the row stays pending (attempts rise, the name stays unpublished). Once `submitted_at` is past 6h it appears in the queue as "Not screened" and Approve works. With the cap at 0 the row is skipped with no attempt counted. Verifies **AC-10**.
- Backfill: an existing name stays visible while pending and while failing. A flag hides it and the queue labels it "Existing name". Verifies **AC-12**.
- Late verdict: the verdict for candidate 1 arrives after candidate 2 (or a clear) and is discarded. Verifies invariant 4.
- `save_recipe_submission`: a user with only a pending candidate submits without being asked for a name. A user with no name gives one, which becomes a pending candidate, and the credit shows the fallback until it clears. Verifies **AC-9**, **AC-1**.

## Build plan

Tracer Bullet: the first slice runs one rename end to end (RPC, trigger, Edge Function, public read, web account page). Later slices thicken it with admin review, limits, mobile, copy, and the backfill.

1. **Migration 1, the thread** (`<ts>_display_name_screening.sql`, with a rollback and `supabase/tests/display_name_screening_check.sql`):
   - create `user_display_name_moderation`, `display_name_screening_daily_total`, and the checks and index;
   - create `apply_display_name` (normalize, characters, clear, no ops, accept; the limit steps 4 and 5 land in task 6 as a `create or replace`) and `set_display_name`, `get_my_display_name`, and `get_display_names`;
   - rewire `save_recipe_submission` and `needs_display_name`;
   - grep the live database for objects depending on `user_display_names` (`pg_depend`), replace its join in `admin_review_queue`, then drop the view;
   - revoke insert and update on `user_preferences.display_name`;
   - create the claim, reserve, and record functions, granted to `service_role`, plus the triggers and the cron.

   Satisfies **AC-1**, **AC-2**, **AC-7**, **AC-8**, **AC-9**, **AC-10**, **AC-14**.
2. **`screen-display-name` Edge Function** (plus `name-verdict.ts` with pure parsing and the prompt builder, plus tests): trigger and sweep modes, the secret key check, the circuit breaker, Sentry with ids only. Satisfies **AC-2**, **AC-3**, **AC-10**.
3. **Shared:** `updateDisplayName` on the RPC, `fetchDisplayNameState`, `fetchDisplayNames` (`comments.ts` and `blocks.ts` off the view), mirrored `validateDisplayName`, the submission error mapping, regenerated `database.types.ts`, and tests beside each file. Satisfies **AC-1**, **AC-8**, **AC-9**, **AC-14**.
4. **Web account page and submit form:** the candidate and the status lines (poll `get_my_display_name` every 5 seconds while pending, for at most 2 minutes, then show "This can take a few minutes"), plus the error messages. Satisfies **AC-11**, **AC-9**.
5. **Migration 2, admin review:** the shared candidates function, `admin_display_name_review_queue`, approve, reset, and `admin_review_count`. **Web admin:** a Names group at the top of Needs review with Approve and Reset, the "Flagged", "Not screened", and "Existing name" labels, and the stale message. Satisfies **AC-3**, **AC-4**, **AC-10**, **AC-12**.
6. **Rename limits:** `apply_display_name` steps 4 and 5 and the flag refund in `record_display_name_screening` (in migration 2, or a third migration if 2 is already applied), plus the retry time in the account page error. Satisfies **AC-5**, **AC-6**.
7. **Mobile account screen and submit form:** the same status lines and errors through the shared calls. Satisfies **AC-11**, **AC-5**.
8. **Fallback copy:** "Community member" replaces "Anonymous" on comments and the Blocked people card, web and mobile, in all 9 locales (check `placeholderMessages.ts`). Satisfies **AC-13**.
9. **Backfill migration** (applied after the function is proven live): insert a moderation row per named user with `pending_display_name = display_name`, `status = 'pending'`, `submitted_at = now()` (3 rows today). The sweep drains them. Satisfies **AC-12**.

## Consequences

**Positive**:
- Every public name passes screening or an admin, and the credit on an approved recipe can't silently become a slur.
- Fixes the hidden bug where no one could see anyone else's comment name.
- The existing readers (`recipe_submitted_by_name`, the submission RPCs) and the theme, locale, and bartender mode writes keep working, because `display_name` keeps its meaning and only its write grant changes.
- An Anthropic outage delays names but doesn't flood the admin queue.

**Negative / tradeoffs**:
- A rename takes up to a minute to show normally, and much longer in an outage (up to an admin's review after 6 hours).
- The rename rules (free first name, one free rename after it, free replacement, three windows) are more logic to test than a single counter.
- The model can wrongly flag a harmless name, and the person waits on an admin.
- Any admin script or test helper that wrote `display_name` directly is now denied.
- Failed calls still use the daily cap, so a long outage can push renames past the cap until the next UTC day.
- Two people can share the same approved name, impersonation of other users isn't checked, and there's no record of which admin approved or reset a name.

**Neutral**:
- `user_display_names` is dropped. Anything outside the repo that reads it (none known) breaks.
- Old mobile builds fail on rename (a request error) until they update. Their other preference writes keep working.

## Migration plan

**Strategy**: staged by migration order (the thread first, the backfill last).
**Phases**:
1. Deploy `screen-display-name` (it does nothing until migration 1 exists, because nothing calls it yet), then apply migration 1 by hand in the SQL editor, then ship the web build with the RPC client. From that point new renames are screened. The mobile release with the RPC client should be submitted before phase 1, so the window where old builds fail to rename is short.
2. Apply migration 2 (admin review and limits), then deploy the web admin UI.
3. Apply the backfill once the trigger and cron show clean runs in the Edge Function logs.

**Rollback**: each migration ships `supabase/rollbacks/<ts>_down.sql`. Migration 1's rollback re-grants the column, restores the view and the old `save_recipe_submission`, and drops the new objects. Pending candidates are discarded (existing approved names are untouched, since they never left `user_preferences`).

**Risks**:
- An unset Vault `secret_key` makes both the trigger and the cron fail. Candidates then wait and surface as "Not screened" after 6 hours, so check the function logs after phase 1.
- An unknown dependent of the view makes the drop fail, which is why the `pg_depend` check comes first.

## Follow-up

- [ ] Reporting a display name (a `display_name` target on `content_reports`) is out of scope. Revisit once community volume grows.
- [ ] An admin action log (who approved or reset which name) is not kept. Add one if moderation disputes come up.
- [ ] Feature 114 (community creator pages) depends on this spec, and can use `get_display_names`.
- [ ] The cron health check (scope I-05) should cover the new `screen-display-name` job.
