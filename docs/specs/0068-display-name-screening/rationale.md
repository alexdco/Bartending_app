# 0068. Screen display names: rationale

## Context

> ⚠️ Premise note: the scope row assumes names are public today and only need screening. The live database shows they aren't public at all. `user_display_names` is a `security_invoker` view (it runs with the caller's permissions) over `user_preferences`, whose only select policy is `auth.uid() = user_id`. So every viewer sees only their own name, and every other comment author shows as "Anonymous". The recipe credit and the admin lists work only because they go through security definer functions (functions that run with their owner's permissions). Screening and the public read path have to be fixed together: making names readable without screening would publish unscreened names, and screening without fixing the read would protect a surface nobody can see. This spec does both.

Display names are set on the account page (web and mobile) through a direct upsert on `user_preferences.display_name`, allowed by a column grant to `authenticated`. They are also set by `save_recipe_submission` the first time someone submits a recipe. The only rule is a trimmed length of 1 to 50 characters. The name appears on comments, as "Submitted by" on approved community recipes (read live, so a rename after approval changes the credit, F-05), on the Blocked people card, and in the admin comment and submission lists.

The project already screens user content with Claude Haiku in two shapes. Photos fail closed: hidden until cleared (spec 0062). Recipe submissions are only advisory, with an admin approving everything anyway (spec 0064). Both use a pg_net trigger, a 5 minute cron backstop, a lease with skip locked, a version token for late verdicts, three attempts, and a daily global cap. There is no admin review step for names, so whatever screening decides is what the public sees.

Forces: a small team on Supabase, the whole community in 9 locales (so character rules can't be Latin only), a cost ceiling on AI calls, and the rule that a name must never be public before it is safe. Not deciding leaves an open channel for slurs and spam attached to approved recipes, and blocks the contributor profile pages that depend on screened names.

## Options considered

### Option 1: Fix in place, a 1:1 moderation side table

Keep `user_preferences.display_name` as the approved value. Put the candidate and its moderation state in a new table keyed by `user_id`, with no client grants. Writes go through a security definer RPC, and a cloned screening function promotes the candidate.

**Pros**:
- Every existing reader keeps reading `display_name` with no change.
- One row per person, so one candidate at a time is enforced by the shape itself.
- No grant work on `user_preferences` beyond revoking writes to one column.
- It reuses a proven pattern line for line.

**Cons**:
- One more table and a join in the owner and admin reads.
- No history of rejected names.

(The first draft put these as 10 columns on `user_preferences`. The cross check showed that meant reworking insert, update, and select grants on a table every theme and locale upsert touches, so it moved to a side table.)

### Option 2: A separate `display_name_reviews` table

One row per candidate, holding its verdict and admin action. `user_preferences.display_name` is updated on approval.

**Pros**:
- A full audit trail, and a clean separation of moderation state from preferences.

**Cons**:
- Two sources of truth to keep in sync, plus extra joins in the owner view and the admin queue.
- It keeps rejected names indefinitely unless a cleanup job is added.

### Option 3: Single column plus status, fallback while pending

Screen `display_name` where it sits and hide it publicly whenever its status isn't approved.

**Pros**:
- The smallest schema.

**Cons**:
- Every rename blanks the person's name everywhere for the screening window, and every reader must filter by status, so one forgotten reader leaks.

### Option 4: Trigger on the existing upsert instead of an RPC

Keep the client upsert and let a before update trigger move the new value into the candidate and enforce limits.

**Pros**:
- Fewer client changes.

**Cons**:
- It silently rewrites what the client wrote. Limit errors surface as raw exceptions instead of the explicit error returns the project's rules call for, and `save_recipe_submission` still needs its own handling.

## Rationale

Option 1 wins on the force that matters most: an unscreened name must never be public, yet a rename shouldn't make someone vanish. Keeping `display_name` as the approved value means the readers that already exist (the credit helper, the submission RPCs, the admin functions) are correct by construction. Only the broken view needs replacing. Option 3 inverts that, so every reader has to remember to filter, which is how leaks happen. Option 2 buys history the engineer chose not to keep, at the cost of a sync problem.

Failing closed (never publishing a name the cap or failures leave unscreened) follows the photo model rather than the submission model, because names have no admin approval step after them. Fail open would make the cap a bypass. Within failing closed, failures retry instead of holding after 3 attempts. Otherwise an Anthropic outage would push every pending rename into the admin queue within minutes. Instead the queue shows a candidate as "Not screened" only once it is 6 hours old. That check is worked out when the queue is read, so it still works when the Edge Function itself is down. The separate daily budget keeps a wave of renames from blocking recipe screening. The rename limit lives in the write RPC (Option 1 over Option 4), so limit errors come back as explicit codes the shared client maps to messages, matching the repo rule on error handling.

The public read moves to a security definer function rather than a definer view, because the Supabase security advisor flags definer views, and a function can cap its input (200 ids) and return only the approved column. Lookup by id doesn't leak anything new, since names are meant to be public once approved.

Smaller calls made while writing:
- **NFC plus a code point deny list** for characters (over a script allow list), because the app ships in 9 locales. The runner up, an allow list, would reject legitimate names.
- **A first name and one rename after it are free**, and so is replacing your own candidate before its verdict, so a typo is always fixable. The runner up (count everything) blocks the most common mistake. A 5 per day cap on candidates of any kind bounds the cost of the free paths.
- **A flag refunds the rename it cost**, because the person never got the name. Failures and cap skips refund nothing, because the candidate stays pending.
- **Errors are raised as `P0001`**, the same as `save_recipe_submission`, so the shared client maps one convention.
- **The owner polls every 5 seconds for at most 2 minutes** (over Realtime), because it is cheap and scoped to one screen. Realtime would be another subscription to manage for a one off status change.
- **Backfill last, as its own migration**, so a broken function can't mass flag existing names before anyone sees the logs.

## Current state audit (2026-11-29)

| Surface | Reads name via | Works for other viewers today |
|---|---|---|
| Comment author (web, mobile) | `user_display_names` view in `packages/shared/src/comments.ts` | No (owner only RLS) |
| Blocked people card | `user_display_names` view in `packages/shared/src/blocks.ts` | No |
| Recipe "Submitted by" | `recipe_submitted_by_name` (definer) | Yes |
| Admin Needs review / comment list | `admin_review_queue` (definer, joins the view, which runs as owner) | Yes |
| Admin submissions | submission RPCs (definer, `user_preferences` join) | Yes |
| Own account page, nav badge | `fetchPreferences` (owner RLS) | Owner only, as intended |

Writers: `updateDisplayName` (direct upsert, column grant from `20260930190000` and `20261010120000`), and `save_recipe_submission` (first name only). The live project has 3 rows with a name.
