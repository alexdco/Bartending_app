# 0079. Personal recipe notes and made it log: rationale

## Context

Users want two private things on a recipe: a remembered tweak ("less syrup next time") and a record of the times they actually made the drink. Today the only per recipe writing is public: comments (spec 0027, with moderation, photos, and safety screening) and ratings (spec 0024). Neither fits private text, and a mistake that exposes a private note publicly would break trust in a way that is hard to repair.

The app runs on Supabase with anonymous sessions, so every guest already has a real user id, and owner scoped data (favorites, pantry, collections, party plans) is the established pattern. Data follows a guest who links Google or Apple, but not one who switches to an existing account. The web recipe page is server rendered and cached, so anything private must stay out of that render. The project's rules ask for shared, non UI logic in `packages/shared`, explicit error results, and one consistent approach across web and mobile.

The feature lives in `packages/shared`, `apps/web`, `apps/mobile`, and `supabase/migrations`, and is part of Slice 40 (scope feature 101). Mocktails only mode (spec 0063) and soft deleted recipes already hide drinks across lists, and any new list must behave the same way. A future recommendation signal (N-09) wants a record of what people really make, so the log should be queryable on the server, not only on a device.

## Options considered

### Option 1: Two owner scoped tables, table API writes, security invoker reads

`recipe_notes` (keyed by user and recipe) and `made_it_entries` (one row per make), each with owner only RLS and no admin policy. Writes go straight through the table API; the panel and the history read through three `security invoker` functions that join `recipes` so its policy handles visibility.

**Pros**:
- Matches favorites and collections exactly, so builders and reviewers know the pattern.
- RLS alone guarantees privacy; no definer function reads private rows, so no policy has to be repeated by hand.
- Each table has its own simple checks; one note per drink is enforced by the key.
- Server side data feeds recommendations later and syncs across devices.

**Cons**:
- Two tables and three functions to maintain.
- Needs network for every write (no offline queue).

### Option 2: Store on the device only

Keep notes and the log in local storage (browser storage on web, AsyncStorage on mobile), with no server tables.

**Pros**:
- Smallest build, no migration, nothing private ever leaves the device.
- Works offline by default.

**Cons**:
- Nothing syncs between web and mobile or between devices; a new phone loses everything.
- Two separate storage implementations, against the shared logic rule.
- No server signal for recommendations later.

### Option 3: A private flag on the existing comments table

Add `is_private` to recipe comments and treat a private comment as a note, with a "made it" flag for log entries.

**Pros**:
- Reuses the comment UI and data path.
- One place for all per recipe text.

**Cons**:
- Comments carry moderation, photo storage, display name, and safety screening pipelines that must each learn to skip private rows; any one that forgets leaks a private note publicly.
- Admin moderation policies would see private notes, breaking "only you can see this".
- Notes and log entries have different shapes and limits than comments.

### Option 4: One journal table with a kind column

A single `recipe_journal` table holding both notes and makes, distinguished by `kind`.

**Pros**:
- One table, one set of policies.

**Cons**:
- Nullable columns and checks that depend on `kind`; "one note per drink" needs a partial unique index instead of a key.
- Every query filters by kind, and the limit trigger must special case it.

## Rationale

Option 1 is the only one that keeps the privacy promise structurally (RLS on dedicated tables, no admin path, no definer reads) while syncing across web and mobile, which the guest to account model and the shared logic rule both call for. Option 3 was rejected because the cost of a single mistake there is a public leak of private text, and comments already have several pipelines that would each need to know about private rows. Option 2 fails the cross device expectation the rest of the app sets and gives recommendations nothing to read. Option 4 saves a table but makes every rule conditional; the engineer chose two tables.

Choices made in the design conversation: guests included (same as collections), one note per recipe, a log entry of date plus optional 140 character comment, one tap logging of today with edit afterwards, edit and delete with an inline 5 second Undo, a panel after the instructions plus a history screen pinned on Saved, mocktail and soft delete hiding like collections, no admin read, no merge on account switch, last save wins, error with retry and no offline queue, the native date picker on mobile, and no print of the note.

Calls made while writing, each with its runner up:
- **Date stored as a device local `date`**, with the upper bound in a trigger at UTC today plus 1, so zones ahead of UTC can log their today. Runner up: a check constraint using `now()`, rejected because a check that depends on the current time is not a true row invariant.
- **Lower date bound 2000-01-01** to catch typos like year 0202. Runner up: no lower bound.
- **20 entries per drink per day** with an advisory lock, copying the collections limit pattern. Runner up: no limit, rejected because a stuck button or script could fill the table.
- **Analytics adjusted**: the engineer chose `drink_logged` with `custom_date` and `has_comment`, but with one tap logging both are always false at log time, so `drink_logged` carries `recipe_id` and `source` instead (`source` leaves room for guided mode logging, feature 103). Runner up: send the two booleans from the edit action as a separate event, rejected to keep two events.
- **Undo as an inline row over an immediate delete**: Remove deletes at once, and Undo inserts the kept row again with its original `id` and `created_at`, so its place in the order is unchanged. Changed after the cross check, with the engineer's agreement. Runner up: the original delayed delete flushed when leaving the screen, rejected because a closing browser tab cannot reliably send the pending request, so "removed" entries would come back.
- **Column scoped grants after `revoke all`**, copying collections, because table level grants would cancel the column limits. The client may send `id` (so optimistic rows match the stored ones) and `created_at` (only for the Undo restore).
- **Panel read as one function** returning the latest 3 as `jsonb`, so the panel has one loading state. Runner up: three table queries.
